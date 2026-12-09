// Loukas server calls. Like Maximus: owner-checked through the caller's RLS client, counted
// before spending (maximus_consume, kind 'build'), never writes product data — the client saves
// what the owner accepts through BizOS' backend.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { MAXIMUS_CAP_MESSAGE, quotaVerdict } from "@/lib/maximus";
import {
  BUILD_KINDS,
  LOUKAS_LIMITS,
  SpecSchema,
  loukasSystemPrompt,
  parsePrototype,
  parseSpec,
  type Spec,
} from "@/lib/loukas";

const PlanInput = z.object({
  orgId: z.string().uuid(),
  brief: z.string().trim().min(20).max(LOUKAS_LIMITS.briefChars),
  client: z.string().trim().max(120).default(""),
  kind: z.enum(BUILD_KINDS).optional(),
});
const ProtoInput = z.object({
  orgId: z.string().uuid(),
  spec: SpecSchema,
  note: z.string().trim().max(600).default(""),
});

async function admit(db: SupabaseClient, userId: string, orgId: string) {
  const { data, error } = await db
    .from("os_orgs")
    .select("id")
    .eq("id", orgId)
    .eq("owner_id", userId)
    .maybeSingle();
  if (error || !data) throw new Error("Loukas travaille pour le propriétaire de l'activité.");
  const quota = await db.rpc("maximus_consume", {
    p_kind: "build",
    p_max: LOUKAS_LIMITS.buildsPerDay,
  });
  const verdict = quotaVerdict(quota.error);
  if (verdict === "cap") throw new Error(MAXIMUS_CAP_MESSAGE);
  if (verdict === "unavailable") throw new Error("Loukas est momentanément indisponible.");
}

export const loukasPlan = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => PlanInput.parse(v))
  .handler(async ({ data, context }): Promise<Spec> => {
    await admit(context.supabase as unknown as SupabaseClient, context.userId, data.orgId);
    const { generateTextViaGateway } = await import("./ai-gateway.server");
    const raw = await generateTextViaGateway(
      loukasSystemPrompt("plan"),
      `Client : ${data.client || "non précisé"}\nType souhaité : ${data.kind ?? "à déduire"}\n<brief>\n${data.brief}\n</brief>`,
    );
    const spec = parseSpec(raw);
    return { ...spec, client: spec.client || data.client, kind: data.kind ?? spec.kind };
  });

export const loukasPrototype = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => ProtoInput.parse(v))
  .handler(async ({ data, context }): Promise<{ html: string }> => {
    await admit(context.supabase as unknown as SupabaseClient, context.userId, data.orgId);
    const { generateTextViaGateway } = await import("./ai-gateway.server");
    const raw = await generateTextViaGateway(
      loukasSystemPrompt("prototype"),
      "<brief>\n" +
        JSON.stringify({
          titre: data.spec.title,
          type: data.spec.kind,
          promesse: data.spec.pitch,
          utilisateurs: data.spec.users,
          fonctionnalites: data.spec.features.map((f) => f.name),
          retours: data.note || undefined,
        }) +
        "\n</brief>",
    );
    return { html: parsePrototype(raw) };
  });
