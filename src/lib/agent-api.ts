// BIIZ agent API: one registry drives the HTTP routes, the OpenAPI document (ChatGPT GPT Actions)
// and the MCP tool list. Every action is executed by the database gateway public.agent_api
// (migration 0019), which checks the token, scopes, business rules and journals every write.
// Pure module: no I/O except the injected fetch in callAgentGateway.

type Json = Record<string, unknown>;

export type AgentAction = {
  name: string;
  write: boolean;
  scope: "read" | "missions" | "plan" | "validate" | "decisions" | "reports" | "team";
  summary: string;
  description: string;
  params: Json; // JSON schema properties
  required?: string[];
};

const uuid = { type: "string", format: "uuid" };
const date = { type: "string", format: "date", description: "AAAA-MM-JJ" };
const reason = {
  type: "string",
  minLength: 3,
  maxLength: 2000,
  description: "Pourquoi : la décision ou l'arbitrage DG qui justifie l'écriture. Journalisé.",
};
const priority = { type: "string", enum: ["P0", "P1", "P2"] };
export const REPORT_KINDS = ["sync_morning", "dg_daily", "dg_close"] as const;
const reportKind = { type: "string", enum: [...REPORT_KINDS] };

export const AGENT_ACTIONS: AgentAction[] = [
  {
    name: "context",
    write: false,
    scope: "read",
    summary: "Contexte de l'organisation",
    description:
      "Commence toujours par là. Renvoie l'agent, l'organisation, la date du jour (Paris), les personnes assignables, objectifs, projets, procédures et compteurs de missions.",
    params: {},
  },
  {
    name: "get_project",write:false,scope:"read",summary:"Lire le dossier métier d’un projet",description:"Lit la configuration déclarée, le statut, le client et la révision du projet de l’organisation. Les sources déclarées ne sont pas des connexions vérifiées.",params:{id:uuid},required:["id"],
  },
  {name:"get_sop",write:false,scope:"read",summary:"Lire une procédure officielle",description:"Lit le texte et la version de la SOP de l’organisation, sans déclarer sa qualification.",params:{id:uuid},required:["id"]},
  {name:"list_mandates",write:false,scope:"read",summary:"Découvrir les mandats",description:"Liste les ordres enregistrés par la direction. Les autorisations sont déclaratives et ne remplacent pas les permissions techniques.",params:{project_id:uuid,include_closed:{type:"boolean"},limit:{type:"integer",minimum:1,maximum:200}}},
  {name:"get_playbook_run",write:false,scope:"read",summary:"Lire une exécution de Playbook",description:"Lit les versions figées, les états, l’affectation des exécutants, les preuves et les qualifications consignées. La pause arrête les transitions natives, pas les actions externes déjà engagées.",params:{id:uuid},required:["id"]},
  {name:"get_project_studio",write:false,scope:"read",summary:"Lire le dossier de production Studio",description:"Lit le candidat, les attestations de recette et leurs preuves ; ne vérifie pas automatiquement le dépôt ou le déploiement.",params:{id:uuid},required:["id"]},
  {name:"get_project_finance",write:false,scope:"read",summary:"Lire contrats et registre financier d’un projet",description:"Lecture seule des contrats et écritures rattachées, en EUR, avec références de preuve. Ne déclenche aucun paiement, facture, signature ou écriture financière.",params:{id:uuid},required:["id"]},
  {name:"get_project_operations",write:false,scope:"read",summary:"Lire les sources, mandats et résultats d’un projet",description:"Retourne les associations confirmées ou déclarées, les mandats et les preuves récentes. Une association confirmée ne prouve pas une connexion API active.",params:{id:uuid,limit:{type:"integer",minimum:1,maximum:200}},required:["id"]},
  {name:"record_project_activity",write:true,scope:"reports",summary:"Enregistrer une analyse, performance ou preuve",description:"Ajoute un résultat observé à un dossier, sans modifier une campagne ni déclarer sa validation. Une performance exige une source confirmée, une période et des métriques explicites ; null = indisponible. Clé de requête unique obligatoire.",params:{project_id:uuid,source_id:uuid,mandate_id:uuid,kind:{type:"string",enum:["analysis","performance","recommendation","action","deliverable","evidence","incident"]},title:{type:"string",maxLength:200},body:{type:"string",maxLength:10000},evidence_ref:{type:"string",maxLength:4000},period_start:date,period_end:date,metrics:{type:"object",additionalProperties:{type:"object",properties:{value:{type:["number","null"]},unit:{type:"string"}},required:["value","unit"],additionalProperties:false}},reason},required:["project_id","kind","title","body","evidence_ref","reason"]},
  {
    name: "list_missions",
    write: false,
    scope: "read",
    summary: "Lister les missions",
    description:
      "Missions de l'organisation, triées par priorité puis échéance. Les missions terminées sont exclues sauf include_done=true.",
    params: {
      status: { type: "string", enum: ["todo", "doing", "blocked", "submitted", "done"] },
      priority,
      project_id: uuid,
      q: { type: "string", description: "Recherche dans le titre et le résultat attendu" },
      include_done: { type: "boolean" },
      limit: { type: "integer", minimum: 1, maximum: 500 },
    },
  },
  {
    name: "get_mission",
    write: false,
    scope: "read",
    summary: "Lire une mission et son historique",
    description:
      "Mission complète avec preuves, historique des statuts (os_audit), replanifications (os_plan_changes), journal agent et étapes de procédure.",
    params: { id: uuid },
    required: ["id"],
  },
  {
    name: "list_decisions",
    write: false,
    scope: "read",
    summary: "Lister les décisions",
    description: "Décisions et arbitrages enregistrés, les plus récents d'abord.",
    params: { limit: { type: "integer", minimum: 1, maximum: 200 } },
  },
  {
    name: "list_reports",
    write: false,
    scope: "read",
    summary: "Lister les rapports DG",
    description: "Rapports DG les plus récents, filtrables par créneau : 06 h synchronisation, 07 h briefing, 20 h clôture.",
    params: { kind: reportKind, limit: { type: "integer", minimum: 1, maximum: 90 } },
  },
  {
    name: "journal",
    write: false,
    scope: "read",
    summary: "Journal des écritures d'agents",
    description:
      "Historique des écritures faites par les agents : action, raison, avant, après. Filtrable par entité.",
    params: { entity_id: uuid, limit: { type: "integer", minimum: 1, maximum: 200 } },
  },
  {
    name: "create_mission",
    write: true,
    scope: "missions",
    summary: "Créer une mission (sans doublon)",
    description:
      "Crée une mission. Si une mission du même titre existe (même terminée), elle est renvoyée avec duplicate=true et rien n'est écrit. Responsable par défaut : le propriétaire. Un agent ne peut jamais être responsable.",
    params: {
      title: { type: "string", minLength: 1, maxLength: 200 },
      expected: {
        type: "string",
        minLength: 1,
        maxLength: 2000,
        description: "Résultat attendu, vérifiable",
      },
      priority,
      due_on: date,
      project_id: uuid,
      sop_id: uuid,
      depends_on: uuid,
      assignee_id: { ...uuid, description: "Personne de context.people ; défaut : propriétaire" },
      pole: { type: "string", maxLength: 80 },
      effort_minutes: { type: "integer", minimum: 5, maximum: 2400 },
      force_new: {
        type: "boolean",
        description: "Créer malgré un titre identique (rarement justifié)",
      },
      reason,
    },
    required: ["title", "expected", "reason"],
  },
  {
    name: "update_mission",
    write: true,
    scope: "missions",
    summary: "Modifier ou prioriser une mission",
    description:
      "Modifie une mission ouverte (todo, doing, blocked) : titre, résultat attendu, priorité, échéance, responsable, projet, pôle, effort. Une mission soumise ou terminée est refusée (mission_closed). Changer une échéance déjà fixée exige confirm_due_change=true.",
    params: {
      id: uuid,
      title: { type: "string", maxLength: 200 },
      expected: { type: "string", maxLength: 2000 },
      priority,
      due_on: { ...date, nullable: true },
      confirm_due_change: { type: "boolean" },
      assignee_id: uuid,
      project_id: { ...uuid, nullable: true },
      pole: { type: "string", maxLength: 80 },
      effort_minutes: { type: "integer", minimum: 5, maximum: 2400 },
      reason,
    },
    required: ["id", "reason"],
  },
  {
    name: "set_mission_status",
    write: true,
    scope: "missions",
    summary: "Faire avancer une mission",
    description:
      "Transitions : todo→doing, blocked→doing, todo|doing→blocked (blocker requis), →submitted (evidence requise), submitted→done (scope validate). Un agent ne rouvre jamais une mission soumise ou terminée.",
    params: {
      id: uuid,
      status: { type: "string", enum: ["doing", "blocked", "submitted", "done"] },
      evidence: {
        type: "string",
        maxLength: 10000,
        description: "Preuve vérifiable (lien, livrable)",
      },
      blocker: { type: "string", maxLength: 5000 },
      checked_steps: { type: "array", items: { type: "integer" } },
      reason,
    },
    required: ["id", "status", "reason"],
  },
  {
    name: "create_project",
    write: true,
    scope: "plan",
    summary: "Créer un projet (sans doublon)",
    description: "Crée un projet ; un titre existant renvoie le projet existant (duplicate=true).",
    params: {
      title: { type: "string", maxLength: 200 },
      outcome: { type: "string", maxLength: 1000 },
      goal_id: uuid,
      due_on: date,
      reason,
    },
    required: ["title", "outcome", "reason"],
  },
  {
    name: "update_project",
    write: true,
    scope: "plan",
    summary: "Modifier un projet",
    description:
      "Modifie titre, résultat, objectif ou échéance d'un projet. Journalisé dans os_plan_changes. Échéance fixée : confirm_due_change=true.",
    params: {
      id: uuid,
      title: { type: "string", maxLength: 200 },
      outcome: { type: "string", maxLength: 1000 },
      goal_id: uuid,
      due_on: date,
      confirm_due_change: { type: "boolean" },
      reason,
    },
    required: ["id", "reason"],
  },
  {
    name: "create_goal",
    write: true,
    scope: "plan",
    summary: "Créer un objectif (sans doublon)",
    description: "Crée un objectif mesurable ; un titre existant renvoie l'existant.",
    params: {
      title: { type: "string", maxLength: 200 },
      metric: { type: "string", maxLength: 300 },
      due_on: date,
      reason,
    },
    required: ["title", "metric", "reason"],
  },
  {
    name: "update_goal",
    write: true,
    scope: "plan",
    summary: "Modifier un objectif",
    description:
      "Modifie titre, indicateur ou échéance d'un objectif via la replanification auditée existante.",
    params: {
      id: uuid,
      title: { type: "string", maxLength: 200 },
      metric: { type: "string", maxLength: 300 },
      due_on: date,
      confirm_due_change: { type: "boolean" },
      reason,
    },
    required: ["id", "reason"],
  },
  {
    name: "create_sop",
    write: true,
    scope: "plan",
    summary: "Publier une procédure (SOP)",
    description: "Publie une procédure ; même titre = nouvelle version. Une étape par ligne.",
    params: {
      title: { type: "string", maxLength: 200 },
      pole: { type: "string", maxLength: 80 },
      steps: { type: "string", maxLength: 20000 },
      reason,
    },
    required: ["title", "steps", "reason"],
  },
  {
    name: "record_decision",
    write: true,
    scope: "decisions",
    summary: "Enregistrer une décision",
    description: "Enregistre une décision ou un arbitrage, avec sa justification.",
    params: {
      title: { type: "string", maxLength: 200 },
      rationale: { type: "string", maxLength: 10000 },
    },
    required: ["title", "rationale"],
  },
  {
    name: "capture",
    write: true,
    scope: "missions",
    summary: "Capturer une idée",
    description: "Dépose une idée dans la boîte de réception de BizOS.",
    params: { body: { type: "string", maxLength: 10000 } },
    required: ["body"],
  },
  {
    name: "upsert_report",
    write: true,
    scope: "reports",
    summary: "Publier un rapport quotidien par créneau",
    description: "Crée ou actualise un seul rapport par organisation, jour et créneau. sync_morning = 06 h, dg_daily = 07 h (défaut historique), dg_close = 20 h. Un créneau ne remplace jamais un autre. Markdown accepté.",
    params: {
      day: date,
      kind: { ...reportKind, default: "dg_daily" },
      title: { type: "string", maxLength: 200 },
      body: { type: "string", maxLength: 20000 },
    },
    required: ["body"],
  },
  {
    name: "invite_member",
    write: true,
    scope: "team",
    summary: "Inviter un membre",
    description:
      "Invite une personne dans l'organisation. Désactivé sauf si le propriétaire a donné le scope team.",
    params: {
      email: { type: "string", format: "email" },
      display_name: { type: "string", maxLength: 120 },
      pole: { type: "string", maxLength: 80 },
      reason,
    },
    required: ["email", "display_name", "reason"],
  },
];

export const AGENT_SCOPES = [
  "read",
  "missions",
  "plan",
  "validate",
  "decisions",
  "reports",
  "team",
] as const;
export type AgentScope = (typeof AGENT_SCOPES)[number];

export const SCOPE_LABELS: Record<AgentScope, string> = {
  read: "Lire missions, preuves, plan et journal",
  missions: "Créer, modifier, prioriser et faire avancer les missions",
  plan: "Projets, objectifs et procédures",
  validate: "Valider une mission soumise",
  decisions: "Enregistrer des décisions",
  reports: "Publier le rapport DG",
  team: "Inviter des membres",
};

export const TOKEN_PATTERN = /^biiz_ag_[0-9a-f]{8}_[0-9a-f]{40}$/;

export function findAction(name: string): AgentAction | undefined {
  return AGENT_ACTIONS.find((a) => a.name === name);
}

export function bearerToken(header: string | null): string | null {
  if (!header) return null;
  const m = /^Bearer\s+(\S+)$/i.exec(header.trim());
  return m?.[1] ?? null;
}

/** Maps a gateway error message to an HTTP status and a stable error code. */
export function mapAgentError(message: string): { status: number; code: string; message: string } {
  const code = /^([a-z_]+)/.exec(message)?.[1] ?? "error";
  const table: Record<string, number> = {
    agent_unauthorized: 401,
    agent_scope_missing: 403,
    forbidden: 403,
    agent_rate_limited: 429,
    mission_not_found: 404,
    project_not_found: 404,
    mandate_not_found: 404,
    sop_not_found: 404,
    source_not_found: 404,
    source_unverified: 422,
    invalid_metrics: 422,
    mandate_conflict: 409,
    mandate_incomplete: 409,
    evidence_required: 422,
    goal_not_found: 404,
    unknown_action: 404,
    mission_closed: 409,
    due_change_needs_confirmation: 409,
    reason_required: 422,
    invalid_args: 422,
    invalid_report_kind: 422,
    invalid_request_id: 422,
    assignee_not_member: 422,
    assignee_is_agent: 422,
    invalid: 422,
    assignee: 422,
    new: 422,
    duplicate: 409,
    insert: 422,
    update: 422,
    value: 422,
  };
  const status = table[code] ?? 400;
  return { status, code: status === 400 ? "rejected" : code, message };
}

export type GatewayResult = { status: number; body: Json };

/** Calls public.agent_api through PostgREST with the publishable key only (no server secret). */
export async function callAgentGateway(
  opts: { url: string; key: string; fetch: typeof fetch },
  token: string,
  action: string,
  args: Json,
  requestId: string | null,
): Promise<GatewayResult> {
  const res = await opts.fetch(`${opts.url.replace(/\/$/, "")}/rest/v1/rpc/agent_api`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      apikey: opts.key,
      ...(opts.key.startsWith("sb_") ? {} : { authorization: `Bearer ${opts.key}` }),
    },
    body: JSON.stringify({
      p_token: token,
      p_action: action,
      p_args: args,
      p_request_id: requestId,
    }),
  });
  const text = await res.text();
  let parsed: unknown = null;
  try {
    parsed = JSON.parse(text);
  } catch {
    /* keep null */
  }
  if (res.ok && parsed && typeof parsed === "object") return { status: 200, body: parsed as Json };
  const msg =
    parsed && typeof parsed === "object" && "message" in parsed
      ? String((parsed as Json)["message"])
      : `gateway_error ${res.status}`;
  const mapped = mapAgentError(msg);
  return {
    status: mapped.status,
    body: { ok: false, error: mapped.code, message: mapped.message },
  };
}

/** OpenAPI 3.1 document for ChatGPT GPT Actions (one operation per action). */
export function openApiDocument(origin: string): Json {
  const paths: Json = {};
  for (const a of AGENT_ACTIONS) {
    const schema: Json = {
      type: "object",
      properties: a.params,
      ...(a.required ? { required: a.required } : {}),
    };
    paths[`/api/agent/v1/${a.name}`] = {
      post: {
        operationId: a.name,
        summary: a.summary,
        description: `${a.description}${a.write ? " Écriture : envoie un en-tête Idempotency-Key unique pour pouvoir réessayer sans doublon." : ""} Scope : ${a.scope}.`,
        // false: ChatGPT offers "Always allow"; the safeguards are enforced server-side by agent_api.
        "x-openai-isConsequential": false,
        parameters: a.write
          ? [
              {
                name: "Idempotency-Key",
                in: "header",
                required: false,
                schema: { type: "string", maxLength: 120 },
              },
            ]
          : [],
        requestBody: { required: true, content: { "application/json": { schema } } },
        responses: {
          "200": {
            description: "ok",
            content: { "application/json": { schema: { $ref: "#/components/schemas/Result" } } },
          },
          default: {
            description: "erreur",
            content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } },
          },
        },
      },
    };
  }
  return {
    openapi: "3.1.0",
    info: {
      title: "BIIZ OS — API agents",
      version: "1.0.0",
      description:
        "Pilotage de BIIZ OS par un agent IA autorisé. Chaque écriture exige une raison, respecte les règles métier de BizOS et est historisée au nom de l'agent (jamais du propriétaire).",
    },
    servers: [{ url: origin }],
    components: {
      securitySchemes: { agentKey: { type: "http", scheme: "bearer", bearerFormat: "biiz_ag" } },
      schemas: {
        Result: {
          type: "object",
          properties: {
            ok: { type: "boolean" },
            action: { type: "string" },
            result: {},
            duplicate: { type: "boolean" },
            changed: { type: "boolean" },
            replayed: { type: "boolean" },
            journal_id: { type: "integer" },
          },
        },
        Error: {
          type: "object",
          properties: {
            ok: { type: "boolean" },
            error: { type: "string" },
            message: { type: "string" },
          },
        },
      },
    },
    security: [{ agentKey: [] }],
    paths,
  };
}

/** MCP tool descriptors (same registry). */
export function mcpTools(): Json[] {
  return AGENT_ACTIONS.map((a) => ({
    name: a.name,
    description: `${a.summary}. ${a.description}`,
    inputSchema: {
      type: "object",
      properties: {
        ...a.params,
        ...(a.write
          ? { request_id: { type: "string", maxLength: 120, description: "Clé d'idempotence" } }
          : {}),
      },
      ...(a.required ? { required: a.required } : {}),
    },
    annotations: { readOnlyHint: !a.write, destructiveHint: false, idempotentHint: !a.write },
  }));
}
