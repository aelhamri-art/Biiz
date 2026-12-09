// BizOS data access. One interface, two implementations:
//  - liveBackend: the existing os_* tables through the signed-in Supabase session (RLS applies).
//  - demoBackend: an in-memory sandbox with fictional rows, never persisted, always labelled in the UI.
// The UI is identical for both, so the demo shows exactly what the live product does.
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  canTransition,
  localDate,
  type Mission,
  type MissionStatus,
  type Priority,
} from "@/lib/os";
import {
  winsFromTasks,
  type BizTask,
  type Decision,
  type Goal,
  type InboxItem,
  type Member,
  type Org,
  type Project,
  type Snapshot,
  type Sop,
  type Win,
} from "@/lib/bizos";
import type { Build, BuildKind, PlannedMission, Spec } from "@/lib/loukas";
import { demoBuilds } from "./loukas-demo";

export type MissionInput = {
  title: string;
  expected: string;
  pole: string;
  priority: Priority;
  assignee_id: string;
  due_on: string | null;
  effort_minutes: number;
  project_id: string | null;
  sop_id: string | null;
};
export type TriageAction =
  | { type: "mission"; input: MissionInput }
  | { type: "decision"; title: string; rationale: string }
  | { type: "archive" };

export interface Backend {
  mode: "live" | "demo";
  userId: string;
  listOrgs(): Promise<Org[]>;
  load(org: Org): Promise<Snapshot>;
  portfolio(): Promise<Mission[]>;
  createOrg(name: string): Promise<void>;
  capture(orgId: string, body: string): Promise<void>;
  transition(
    m: Mission,
    to: MissionStatus,
    evidence: string,
    blocker: string,
    steps: number[],
  ): Promise<void>;
  createMission(orgId: string, input: MissionInput): Promise<void>;
  createGoal(orgId: string, title: string, metric: string, due_on: string | null): Promise<void>;
  createProject(
    orgId: string,
    title: string,
    outcome: string,
    goal_id: string | null,
    due_on: string | null,
  ): Promise<void>;
  recordDecision(orgId: string, title: string, rationale: string): Promise<void>;
  triage(item: InboxItem, action: TriageAction): Promise<void>;
  /** Loukas client builds (owner only). Throws "loukas_missing" when the table is not installed. */
  listBuilds(orgId: string): Promise<Build[]>;
  createBuild(orgId: string, input: BuildInput): Promise<string>;
  updateBuild(b: Build, patch: BuildPatch): Promise<void>;
  /** Creates the SOP, the project and its missions, then moves the build to construction. */
  launchBuild(
    b: Build,
    spec: Spec,
    sop: { title: string; steps: string },
    missions: PlannedMission[],
  ): Promise<void>;
  deleteBuild(b: Build): Promise<void>;
}
export type BuildInput = {
  title: string;
  client: string;
  kind: BuildKind;
  brief: string;
  spec: Spec;
};
export type BuildPatch = Partial<
  Pick<Build, "spec" | "prototype_html" | "stage" | "checks" | "live_url" | "title" | "client">
>;

const PDF_RECORD_PREFIX = "AXIUM-PDF-TECH001-V1:";

function fail(error: unknown): never {
  const message = (error as { message?: string })?.message;
  throw new Error(message || "Action impossible.");
}

export function liveBackend(client: SupabaseClient, userId: string): Backend {
  async function rows<T>(table: string, org?: string): Promise<T[]> {
    const out: T[] = [];
    for (let offset = 0; ; offset += 500) {
      const base = client.from(table).select("*");
      const q = table === "os_sops" ? base.not("title", "like", PDF_RECORD_PREFIX + "%") : base;
      const { data, error } = await (org ? q.eq("org_id", org) : q)
        .order("created_at", { ascending: false })
        .order(table === "os_members" ? "user_id" : "id")
        .range(offset, offset + 499);
      if (error) fail(error);
      out.push(...((data ?? []) as T[]));
      if ((data ?? []).length < 500) return out;
    }
  }
  async function insert(table: string, values: Record<string, unknown>) {
    const { error } = await client.from(table).insert(values);
    if (error) fail(error);
  }
  return {
    mode: "live",
    userId,
    async listOrgs() {
      const { error } = await client.rpc("os_claim_invites");
      if (error) fail(error);
      return rows<Org>("os_orgs");
    },
    async load(org) {
      const owner = org.owner_id === userId;
      const id = org.id;
      const none = <T>() => Promise.resolve([] as T[]);
      const [tasks, sops, inbox, goals, projects, members, decisions] = await Promise.all([
        rows<BizTask>("os_tasks", id),
        rows<Sop>("os_sops", id),
        rows<InboxItem>("os_inbox", id),
        owner ? rows<Goal>("os_goals", id) : none<Goal>(),
        owner ? rows<Project>("os_projects", id) : none<Project>(),
        owner ? rows<Member>("os_members", id) : none<Member>(),
        owner ? rows<Decision>("os_decisions", id) : none<Decision>(),
      ]);
      const { data: readiness, error } = await client.rpc("os_dependency_readiness", { _org: id });
      if (error) fail(error);
      const ready = new Map(
        ((readiness ?? []) as { task_id: string; ready: boolean }[]).map((r) => [
          r.task_id,
          r.ready,
        ]),
      );
      for (const t of tasks) t.dependency_ready = ready.get(t.id) ?? false;
      let wins: Win[];
      if (owner) {
        const audit = await rows<{ task_id: string; new_status: string; created_at: string }>(
          "os_audit",
          id,
        );
        wins = audit
          .filter((a) => a.new_status === "done")
          .map((a) => ({ task_id: a.task_id, at: a.created_at }));
      } else wins = winsFromTasks(tasks);
      return { org, owner, userId, goals, projects, tasks, sops, inbox, members, decisions, wins };
    },
    portfolio: () => rows<Mission>("os_tasks"),
    createOrg: (name) => insert("os_orgs", { name }),
    capture: (orgId, body) => insert("os_inbox", { org_id: orgId, body }),
    async transition(m, to, evidence, blocker, steps) {
      const { data, error } = await client
        .from("os_tasks")
        .update({ status: to, evidence, blocker, checked_steps: steps })
        .eq("org_id", m.org_id)
        .eq("id", m.id)
        .eq("status", m.status)
        .select("id")
        .maybeSingle();
      if (error) fail(error);
      if (!data) throw new Error("Mission modifiée ailleurs ou accès refusé. Actualise.");
    },
    createMission: (orgId, input) => insert("os_tasks", { org_id: orgId, ...input }),
    createGoal: (orgId, title, metric, due_on) =>
      insert("os_goals", { org_id: orgId, title, metric, due_on }),
    createProject: (orgId, title, outcome, goal_id, due_on) =>
      insert("os_projects", { org_id: orgId, title, outcome, goal_id, due_on }),
    recordDecision: (orgId, title, rationale) =>
      insert("os_decisions", { org_id: orgId, title, rationale }),
    async triage(item, action) {
      // The capture is closed only after its outcome is stored, so a failure never loses it.
      if (action.type === "mission")
        await insert("os_tasks", { org_id: item.org_id, ...action.input });
      if (action.type === "decision")
        await insert("os_decisions", {
          org_id: item.org_id,
          title: action.title,
          rationale: action.rationale,
        });
      const { error } = await client
        .from("os_inbox")
        .update({ processed: true })
        .eq("org_id", item.org_id)
        .eq("id", item.id);
      if (error) fail(error);
    },
    async listBuilds(orgId) {
      const { data, error } = await client
        .from("os_builds")
        .select("*")
        .eq("org_id", orgId)
        .order("created_at", { ascending: false })
        .limit(200);
      if (error) {
        if (/os_builds|schema cache|does not exist/i.test(error.message ?? ""))
          throw new Error("loukas_missing");
        fail(error);
      }
      return (data ?? []) as Build[];
    },
    async createBuild(orgId, input) {
      const { data, error } = await client
        .from("os_builds")
        .insert({ org_id: orgId, ...input })
        .select("id")
        .single();
      if (error) fail(error);
      return (data as { id: string }).id;
    },
    async updateBuild(b, patch) {
      const { error } = await client
        .from("os_builds")
        .update({ ...patch, updated_at: new Date().toISOString() })
        .eq("org_id", b.org_id)
        .eq("id", b.id);
      if (error) fail(error);
    },
    async launchBuild(b, spec, sop, missions) {
      const one = async (table: string, values: Record<string, unknown>) => {
        const { data, error } = await client.from(table).insert(values).select("id").single();
        if (error) fail(error);
        return (data as { id: string }).id;
      };
      const sopId =
        b.sop_id ??
        (await one("os_sops", {
          org_id: b.org_id,
          title: sop.title,
          pole: "Delivery",
          version: 1,
          steps: sop.steps,
        }));
      const projectId =
        b.project_id ??
        (await one("os_projects", {
          org_id: b.org_id,
          title: spec.title,
          outcome: spec.pitch,
          due_on: missions[missions.length - 1]?.due_on ?? null,
        }));
      // Record the links first so a retry never duplicates the project or the SOP.
      const { error: linkError } = await client
        .from("os_builds")
        .update({ project_id: projectId, sop_id: sopId, updated_at: new Date().toISOString() })
        .eq("org_id", b.org_id)
        .eq("id", b.id);
      if (linkError) fail(linkError);
      const { error } = await client.from("os_tasks").insert(
        missions.map((m) => ({
          org_id: b.org_id,
          ...m,
          assignee_id: userId,
          project_id: projectId,
          sop_id: sopId,
        })),
      );
      if (error) fail(error);
      const { error: stageError } = await client
        .from("os_builds")
        .update({ stage: "construction", updated_at: new Date().toISOString() })
        .eq("org_id", b.org_id)
        .eq("id", b.id);
      if (stageError) fail(stageError);
    },
    async deleteBuild(b) {
      const { error } = await client
        .from("os_builds")
        .delete()
        .eq("org_id", b.org_id)
        .eq("id", b.id);
      if (error) fail(error);
    },
  };
}

// ─── Demo sandbox ─────────────────────────────────────────────────────────────
const shift = (days: number) => {
  const d = new Date(localDate() + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};
const at = (days: number, hour = 10) =>
  new Date(shift(days) + `T${String(hour).padStart(2, "0")}:00:00Z`).toISOString();

export function demoBackend(): Backend {
  const me = "demo-me";
  let seq = 0;
  const uid = (p: string) => `${p}-${++seq}`;
  const orgs: Org[] = [
    { id: "org-nova", name: "Atelier Nova", owner_id: me },
    { id: "org-kairos", name: "Kaïros Conseil", owner_id: me },
  ];
  const members: Member[] = [
    { user_id: "u-lea", org_id: "org-nova", pole: "Delivery", display_name: "Léa" },
    { user_id: "u-sam", org_id: "org-nova", pole: "Sales", display_name: "Samir" },
    { user_id: "u-ines", org_id: "org-nova", pole: "Growth", display_name: "Inès" },
  ];
  const goals: Goal[] = [
    {
      id: "g1",
      org_id: "org-nova",
      title: "Signer 6 nouveaux clients récurrents",
      metric: "6 contrats signés",
      due_on: shift(40),
      created_at: at(-50),
    },
    {
      id: "g2",
      org_id: "org-nova",
      title: "Livrer chaque projet en moins de 21 jours",
      metric: "Délai moyen ≤ 21 j",
      due_on: shift(20),
      created_at: at(-40),
    },
    {
      id: "g3",
      org_id: "org-nova",
      title: "Lancer l'offre Studio",
      metric: "Page + 3 premiers clients",
      due_on: shift(60),
      created_at: at(-5),
    },
    {
      id: "g4",
      org_id: "org-kairos",
      title: "Stabiliser 20 k€ de revenu mensuel",
      metric: "20 k€ MRR",
      due_on: shift(90),
      created_at: at(-30),
    },
  ];
  const projects: Project[] = [
    {
      id: "p1",
      org_id: "org-nova",
      title: "Machine de prospection",
      outcome: "40 rendez-vous qualifiés",
      goal_id: "g1",
      due_on: shift(30),
      created_at: at(-48),
    },
    {
      id: "p2",
      org_id: "org-nova",
      title: "Refonte du process de livraison",
      outcome: "Checklist livrée + 3 projets pilotes",
      goal_id: "g2",
      due_on: shift(18),
      created_at: at(-38),
    },
    {
      id: "p3",
      org_id: "org-kairos",
      title: "Offre d'accompagnement trimestrielle",
      outcome: "Offre packagée et vendue 2 fois",
      goal_id: "g4",
      due_on: shift(45),
      created_at: at(-28),
    },
  ];
  const sops: Sop[] = [
    {
      id: "s1",
      org_id: "org-nova",
      title: "Lancement d'un projet client",
      pole: "Delivery",
      version: 2,
      created_at: at(-60),
      steps:
        "Relire le devis signé et noter le périmètre exact\nCréer le dossier projet partagé\nPlanifier l'appel de lancement sous 48 h\nEnvoyer le récapitulatif : objectifs, livrables, dates, interlocuteurs\nCréer les missions de production dans BizOS\nConfirmer la date de livraison au client par écrit",
    },
    {
      id: "s2",
      org_id: "org-nova",
      title: "Relance d'un prospect qualifié",
      pole: "Sales",
      version: 1,
      created_at: at(-45),
      steps:
        "Relire l'historique et la dernière objection\nPréparer une raison concrète de rappeler\nAppeler (2 tentatives maximum)\nConsigner la réponse et la prochaine action datée\nEnvoyer le message de suivi dans l'heure",
    },
    {
      id: "s3",
      org_id: "org-nova",
      title: "Clôture et retour d'expérience projet",
      pole: "Delivery",
      version: 1,
      created_at: at(-20),
      steps:
        "Obtenir la validation écrite du client\nArchiver les livrables finaux\nÉmettre la facture de solde\nDemander un avis client\nNoter 3 enseignements et l'amélioration de procédure associée",
    },
  ];
  const t = (o: Partial<BizTask> & Pick<BizTask, "id" | "title">): BizTask => ({
    org_id: "org-nova",
    pole: "Delivery",
    priority: "P1",
    due_on: null,
    expected: "",
    status: "todo",
    evidence: "",
    blocker: "",
    assignee_id: me,
    project_id: null,
    sop_id: null,
    created_at: at(-10),
    effort_minutes: 60,
    depends_on: null,
    checked_steps: [],
    dependency_ready: true,
    updated_at: at(-10),
    ...o,
  });
  const tasks: BizTask[] = [
    t({
      id: "m1",
      title: "Valider la proposition commerciale Groupe Arpège",
      pole: "Sales",
      priority: "P0",
      due_on: shift(0),
      effort_minutes: 45,
      project_id: "p1",
      expected: "Proposition envoyée, prix et périmètre validés par la direction.",
      status: "submitted",
      assignee_id: "u-sam",
      evidence: "Proposition v3 jointe au dossier client, remise limitée à 8 %.",
    }),
    t({
      id: "m2",
      title: "Appeler les 12 prospects chauds de la semaine",
      pole: "Sales",
      priority: "P0",
      due_on: shift(1),
      effort_minutes: 90,
      project_id: "p1",
      sop_id: "s2",
      expected: "12 appels passés, prochaine action datée pour chacun.",
      status: "doing",
      checked_steps: [1, 2],
    }),
    t({
      id: "m3",
      title: "Rédiger la checklist de livraison v1",
      pole: "Delivery",
      priority: "P1",
      due_on: shift(-2),
      effort_minutes: 60,
      project_id: "p2",
      expected: "Checklist publiée comme procédure, relue par Léa.",
    }),
    t({
      id: "m4",
      title: "Lancer le projet Maison Liane",
      pole: "Delivery",
      priority: "P1",
      due_on: shift(2),
      effort_minutes: 60,
      project_id: "p2",
      sop_id: "s1",
      assignee_id: "u-lea",
      expected: "Appel de lancement tenu, récapitulatif envoyé.",
      status: "blocked",
      blocker: "Le client n'a pas encore renvoyé le devis signé.",
    }),
    t({
      id: "m5",
      title: "Préparer la séquence LinkedIn de janvier",
      pole: "Growth",
      priority: "P2",
      due_on: shift(6),
      effort_minutes: 120,
      project_id: "p1",
      assignee_id: "u-ines",
      expected: "8 posts programmés, 1 par thème d'expertise.",
      status: "doing",
    }),
    t({
      id: "m6",
      title: "Fixer les tarifs de l'offre Studio",
      pole: "Direction générale",
      priority: "P1",
      due_on: shift(3),
      effort_minutes: 30,
      expected: "Grille tarifaire décidée et documentée.",
    }),
    t({
      id: "m7",
      title: "Clôturer le projet Atelier Brun",
      pole: "Delivery",
      priority: "P1",
      due_on: shift(-1),
      project_id: "p2",
      sop_id: "s3",
      assignee_id: "u-lea",
      expected: "Validation client écrite + facture de solde émise.",
      status: "submitted",
      evidence: "Validation par email du 08/12, facture F-2026-118 émise.",
    }),
    t({
      id: "m8",
      title: "Relancer la facture Groupe Arpège",
      pole: "Finance & Operations",
      priority: "P1",
      due_on: shift(-4),
      effort_minutes: 15,
      expected: "Paiement reçu ou date d'encaissement confirmée.",
      assignee_id: "u-sam",
    }),
    t({
      id: "m9",
      title: "Envoyer le bilan trimestriel au client Kestrel",
      org_id: "org-kairos",
      pole: "Delivery",
      priority: "P0",
      due_on: shift(0),
      effort_minutes: 60,
      project_id: "p3",
      expected: "Bilan envoyé avec les 3 recommandations.",
    }),
    t({
      id: "m10",
      title: "Packager l'offre trimestrielle",
      org_id: "org-kairos",
      pole: "Product & Innovation",
      priority: "P1",
      due_on: shift(-3),
      effort_minutes: 90,
      project_id: "p3",
      status: "blocked",
      blocker: "Arbitrage prix en attente.",
    }),
  ];
  const doneTitles = [
    "Qualifier les leads du salon",
    "Publier l'étude de cas Brun",
    "Mettre à jour le pipeline",
    "Signer Maison Liane",
    "Former Inès au process de relance",
    "Envoyer 3 devis",
    "Finaliser le kit de lancement",
    "Audit des projets en cours",
    "Clore le dossier Ferrand",
    "Caler le comité mensuel",
  ];
  const wins: Win[] = [];
  const pattern = [
    -1, -2, -3, -5, -6, -8, -9, -10, -12, -15, -16, -17, -19, -22, -23, -26, -29, -30, -33, -36,
    -40, -43, -44, -50, -51, -57, -58, -64,
  ];
  pattern.forEach((d, i) => {
    const id = "w" + i;
    tasks.push(
      t({
        id,
        title: doneTitles[i % doneTitles.length] ?? "Mission",
        status: "done",
        evidence: "Preuve archivée.",
        project_id: i % 3 === 0 ? "p1" : i % 3 === 1 ? "p2" : null,
        assignee_id: [me, "u-lea", "u-sam", "u-ines"][i % 4] ?? me,
        created_at: at(d - 3),
        updated_at: at(d, 9 + (i % 8)),
      }),
    );
    wins.push({ task_id: id, at: at(d, 9 + (i % 8)) });
    if (i % 4 === 0) {
      tasks.push(
        t({
          id: id + "b",
          title: (doneTitles[(i + 3) % doneTitles.length] ?? "Mission") + " (suite)",
          status: "done",
          evidence: "OK",
          assignee_id: "u-lea",
          created_at: at(d - 2),
          updated_at: at(d, 15),
        }),
      );
      wins.push({ task_id: id + "b", at: at(d, 15) });
    }
  });
  const inbox: InboxItem[] = [
    {
      id: "i1",
      org_id: "org-nova",
      body: "Idée : proposer un audit gratuit de 30 min aux leads froids pour les réactiver",
      created_at: at(-4),
      processed: false,
    },
    {
      id: "i2",
      org_id: "org-nova",
      body: "Le client Ferrand demande s'il peut décaler la livraison de 2 semaines",
      created_at: at(-1),
      processed: false,
    },
    {
      id: "i3",
      org_id: "org-nova",
      body: "Recruter un freelance motion design pour janvier ?",
      created_at: at(0, 8),
      processed: false,
    },
  ];
  const decisions: Decision[] = [
    {
      id: "d1",
      org_id: "org-nova",
      title: "Pas de remise au-delà de 10 %",
      rationale: "Protéger la marge. Toute exception passe par la direction.",
      created_at: at(-12),
    },
  ];
  const wait = () => new Promise((r) => setTimeout(r, 120));
  const builds: Build[] = demoBuilds("org-nova", at);
  const byOrg = <T extends { org_id: string }>(list: T[], id: string) =>
    list.filter((x) => x.org_id === id);
  const findTask = (id: string) => tasks.find((x) => x.id === id);
  const readiness = (x: BizTask) => !x.depends_on || findTask(x.depends_on)?.status === "done";
  const newTask = (orgId: string, input: MissionInput) => {
    tasks.unshift(
      t({
        id: uid("m"),
        org_id: orgId,
        ...input,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }),
    );
  };
  return {
    mode: "demo",
    userId: me,
    async listOrgs() {
      await wait();
      return orgs.map((o) => ({ ...o }));
    },
    async load(org) {
      await wait();
      const ts = byOrg(tasks, org.id).map((x) => ({
        ...x,
        checked_steps: [...(x.checked_steps ?? [])],
        dependency_ready: readiness(x),
      }));
      const ids = new Set(ts.map((x) => x.id));
      return {
        org,
        owner: true,
        userId: me,
        goals: byOrg(goals, org.id),
        projects: byOrg(projects, org.id),
        tasks: ts,
        sops: byOrg(sops, org.id),
        inbox: byOrg(inbox, org.id).map((x) => ({ ...x })),
        members: byOrg(members, org.id),
        decisions: byOrg(decisions, org.id),
        wins: wins.filter((w) => ids.has(w.task_id)),
      };
    },
    async portfolio() {
      await wait();
      return tasks.map((x) => ({ ...x }));
    },
    async createOrg(name) {
      await wait();
      orgs.push({ id: uid("org"), name, owner_id: me });
    },
    async capture(orgId, body) {
      await wait();
      inbox.unshift({
        id: uid("i"),
        org_id: orgId,
        body,
        created_at: new Date().toISOString(),
        processed: false,
      });
    },
    async transition(m, to, evidence, blocker, steps) {
      await wait();
      const row = findTask(m.id);
      if (!row || row.status !== m.status) throw new Error("Mission modifiée ailleurs. Actualise.");
      if (to !== m.status && !canTransition(m.status, to, true, evidence, blocker))
        throw new Error("Transition refusée par les règles de validation.");
      Object.assign(row, {
        status: to,
        evidence,
        blocker,
        checked_steps: steps,
        updated_at: new Date().toISOString(),
      });
      if (to === "done") wins.push({ task_id: row.id, at: new Date().toISOString() });
    },
    async createMission(orgId, input) {
      await wait();
      newTask(orgId, input);
    },
    async createGoal(orgId, title, metric, due_on) {
      await wait();
      goals.unshift({
        id: uid("g"),
        org_id: orgId,
        title,
        metric,
        due_on,
        created_at: new Date().toISOString(),
      });
    },
    async createProject(orgId, title, outcome, goal_id, due_on) {
      await wait();
      projects.unshift({
        id: uid("p"),
        org_id: orgId,
        title,
        outcome,
        goal_id,
        due_on,
        created_at: new Date().toISOString(),
      });
    },
    async recordDecision(orgId, title, rationale) {
      await wait();
      decisions.unshift({
        id: uid("d"),
        org_id: orgId,
        title,
        rationale,
        created_at: new Date().toISOString(),
      });
    },
    async triage(item, action) {
      await wait();
      if (action.type === "mission") newTask(item.org_id, action.input);
      if (action.type === "decision")
        decisions.unshift({
          id: uid("d"),
          org_id: item.org_id,
          title: action.title,
          rationale: action.rationale,
          created_at: new Date().toISOString(),
        });
      const row = inbox.find((x) => x.id === item.id);
      if (row) row.processed = true;
    },
    async listBuilds(orgId) {
      await wait();
      return builds.filter((b) => b.org_id === orgId).map((b) => ({ ...b, checks: [...b.checks] }));
    },
    async createBuild(orgId, input) {
      await wait();
      const id = uid("b");
      const now = new Date().toISOString();
      builds.unshift({
        id,
        org_id: orgId,
        ...input,
        prototype_html: null,
        stage: "cadrage",
        checks: [],
        live_url: null,
        project_id: null,
        sop_id: null,
        created_at: now,
        updated_at: now,
      });
      return id;
    },
    async updateBuild(b, patch) {
      await wait();
      const row = builds.find((x) => x.id === b.id);
      if (!row) throw new Error("Projet introuvable.");
      Object.assign(row, patch, { updated_at: new Date().toISOString() });
    },
    async launchBuild(b, spec, sop, missions) {
      await wait();
      const row = builds.find((x) => x.id === b.id);
      if (!row) throw new Error("Projet introuvable.");
      const sopId = row.sop_id ?? uid("s");
      if (!row.sop_id)
        sops.unshift({
          id: sopId,
          org_id: b.org_id,
          title: sop.title,
          pole: "Delivery",
          version: 1,
          steps: sop.steps,
          created_at: new Date().toISOString(),
        });
      const projectId = row.project_id ?? uid("p");
      if (!row.project_id)
        projects.unshift({
          id: projectId,
          org_id: b.org_id,
          title: spec.title,
          outcome: spec.pitch,
          goal_id: null,
          due_on: missions[missions.length - 1]?.due_on ?? null,
          created_at: new Date().toISOString(),
        });
      for (const m of [...missions].reverse())
        newTask(b.org_id, { ...m, assignee_id: me, project_id: projectId, sop_id: sopId });
      Object.assign(row, {
        project_id: projectId,
        sop_id: sopId,
        stage: "construction",
        updated_at: new Date().toISOString(),
      });
    },
    async deleteBuild(b) {
      await wait();
      const i = builds.findIndex((x) => x.id === b.id);
      if (i >= 0) builds.splice(i, 1);
    },
  };
}
