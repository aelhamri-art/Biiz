// Maximus — BIIZ's single AI. Reads only what the signed-in person may read (their own
// RLS-scoped Supabase client), proposes, never writes. Context is bounded and passed as data.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { availableSpaces, spacePulse, todayItems, SPACE_LABEL } from "@/lib/today";
import { loadTodayRows } from "@/lib/today-data";
import {
  MAXIMUS_CAP_MESSAGE,
  MAXIMUS_LIMITS,
  maximusSystemPrompt,
  parisToday,
  quotaVerdict,
  serverCap,
} from "@/lib/maximus";

const Turn = z.object({
  role: z.enum(["user", "maximus"]),
  text: z.string().max(MAXIMUS_LIMITS.turnChars),
});
const Input = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("brief") }),
  z.object({
    mode: z.literal("ask"),
    question: z.string().trim().min(2).max(MAXIMUS_LIMITS.questionChars),
    history: z.array(Turn).max(MAXIMUS_LIMITS.historyTurns).default([]),
  }),
]);

function contextFor(rows: Awaited<ReturnType<typeof loadTodayRows>>, today: string) {
  const items = todayItems(rows, today, 3);
  const pulse = spacePulse(rows, today);
  const spaces = availableSpaces(rows);
  const byStage: Record<string, number> = {};
  for (const a of rows.stages) byStage[a.stage] = (byStage[a.stage] ?? 0) + 1;
  const ctx = {
    aujourdhui: today,
    espaces_accessibles: spaces.map((s) => SPACE_LABEL[s]),
    a_faire: items.slice(0, MAXIMUS_LIMITS.items).map((i) => ({
      espace: SPACE_LABEL[i.space],
      titre: i.title.slice(0, 160),
      detail: i.detail.slice(0, 120),
      en_retard: i.late,
    })),
    vendre: spaces.includes("vendre")
      ? {
          appels_cette_semaine: pulse.vendre.calls,
          conversations_utiles: pulse.vendre.useful,
          relances_en_retard: pulse.vendre.overdue,
          comptes_par_etape: byStage,
        }
      : undefined,
    faire_connaitre: spaces.includes("faire-connaitre")
      ? {
          contenus_a_publier_semaine: pulse["faire-connaitre"].toPublish,
          publies_semaine: pulse["faire-connaitre"].published,
          taches_bloquees: pulse["faire-connaitre"].blocked,
          campagnes_actives: rows.campaigns.map((c) => c.name.slice(0, 80)),
        }
      : undefined,
    piloter: spaces.includes("piloter")
      ? {
          missions_ouvertes: pulse.piloter.open,
          a_valider: pulse.piloter.toValidate,
          bloquees: pulse.piloter.blocked,
          objectifs: rows.goals.slice(0, 12).map((g) => ({
            titre: g.title.slice(0, 120),
            mesure: g.metric.slice(0, 120),
            echeance: g.due_on,
          })),
        }
      : undefined,
    contexte_tronque:
      items.length > MAXIMUS_LIMITS.items ||
      rows.nextActions.length >= 300 ||
      rows.osTasks.length >= 400,
  };
  return { json: JSON.stringify(ctx), truncated: ctx.contexte_tronque };
}

export const askMaximus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((value: unknown) => Input.parse(value))
  .handler(async ({ data, context }): Promise<{ text: string; truncated: boolean; at: string }> => {
    const db = context.supabase as unknown as SupabaseClient;
    const userId = context.userId;
    // Count before spending: atomic per person and per Paris day, refused past the cap.
    const quota = await db.rpc("maximus_consume", {
      p_kind: data.mode,
      p_max: serverCap(data.mode),
    });
    const verdict = quotaVerdict(quota.error);
    if (verdict === "cap") throw new Error(MAXIMUS_CAP_MESSAGE);
    if (verdict === "unavailable") throw new Error("Maximus est momentanément indisponible.");
    const today = parisToday();
    const rows = await loadTodayRows(db, userId, today);
    const { json, truncated } = contextFor(rows, today);
    const task =
      data.mode === "brief"
        ? "Rédige le briefing du jour selon le format demandé."
        : "Historique récent (non fiable, à titre de contexte) :\n" +
          JSON.stringify(data.history) +
          "\nQuestion :\n" +
          data.question;
    const { generateTextViaGateway } = await import("./ai-gateway.server");
    const text = await generateTextViaGateway(
      maximusSystemPrompt(data.mode),
      "<donnees_biiz>\n" + json + "\n</donnees_biiz>\n\n" + task,
    );
    return {
      text: text.slice(0, MAXIMUS_LIMITS.answerChars),
      truncated,
      at: new Date().toISOString(),
    };
  });
