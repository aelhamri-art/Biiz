// Reads every row "Aujourd'hui" and Maximus need, through the caller's own Supabase
// client: RLS decides what is visible. Shared by the browser page and the Maximus server function.
import type { SupabaseClient } from "@supabase/supabase-js";
import { addDaysIso, type TodayRows } from "@/lib/today";

export type TodayData = Awaited<ReturnType<typeof loadTodayRows>>;

async function read<T>(q: PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> {
  const { data, error } = await q;
  if (error) throw new Error("Lecture des données impossible.");
  return (data ?? []) as T[];
}

// The companies layer (migration 0017) may not be installed yet: read it when it is, never fail without it.
async function readOptional<T>(
  q: PromiseLike<{ data: unknown; error: unknown }>,
): Promise<T[] | null> {
  const { data, error } = await q;
  return error ? null : ((data ?? []) as T[]);
}

export async function loadTodayRows(
  db: SupabaseClient,
  userId: string,
  today: string,
): Promise<
  TodayRows & {
    stages: { stage: string }[];
    campaigns: { name: string; status: string; end_date: string | null }[];
    goals: { title: string; metric: string; due_on: string | null }[];
  }
> {
  const since = addDaysIso(today, -14),
    until = addDaysIso(today, 14);
  const [
    workspaces,
    nextActions,
    activities,
    tasks,
    contents,
    orgs,
    osTasks,
    stages,
    campaigns,
    goals,
    companies,
    roles,
  ] = await Promise.all([
    readOptional<TodayRows["workspaces"][number]>(
      db.from("workspaces").select("id,name,app,company_id"),
    ).then(
      (rows) =>
        rows ?? read<TodayRows["workspaces"][number]>(db.from("workspaces").select("id,name,app")),
    ),
    read<TodayRows["nextActions"][number]>(
      db
        .from("sales_next_actions")
        .select("id,workspace_id,account_id,label,next_action_date,assignee_id,created_by,done_at")
        .is("done_at", null)
        .lte("next_action_date", until)
        .order("next_action_date")
        .limit(300),
    ),
    read<TodayRows["activities"][number]>(
      db
        .from("sales_activities")
        .select("actor_id,outcome,created_at")
        .gte("created_at", since + "T00:00:00Z")
        .limit(1000),
    ),
    read<TodayRows["tasks"][number]>(
      db
        .from("tasks")
        .select("id,workspace_id,title,status,due_date,assignee_id,created_by")
        .neq("status", "termine")
        .limit(300),
    ),
    read<TodayRows["contents"][number]>(
      db
        .from("contents")
        .select("id,workspace_id,title,status,due_date,publish_date,platform,assignee_id")
        .or(`publish_date.gte.${since},due_date.gte.${since}`)
        .limit(300),
    ),
    readOptional<TodayRows["orgs"][number]>(
      db.from("os_orgs").select("id,name,owner_id,company_id"),
    ).then(
      (rows) =>
        rows ?? read<TodayRows["orgs"][number]>(db.from("os_orgs").select("id,name,owner_id")),
    ),
    read<TodayRows["osTasks"][number]>(
      db
        .from("os_tasks")
        .select("id,org_id,title,status,priority,due_on,assignee_id,effort_minutes")
        .neq("status", "done")
        .limit(400),
    ),
    read<{ stage: string }>(db.from("sales_accounts").select("stage").limit(2000)),
    read<{ name: string; status: string; end_date: string | null }>(
      db.from("campaigns").select("name,status,end_date").eq("status", "active").limit(30),
    ),
    read<{ title: string; metric: string; due_on: string | null }>(
      db.from("os_goals").select("title,metric,due_on").limit(30),
    ),
    readOptional<{ id: string; name: string; owner_id: string }>(
      db
        .from("biiz_companies" as never)
        .select("id,name,owner_id")
        .order("created_at"),
    ),
    read<{ workspace_id: string; role: string }>(
      db.from("workspace_members").select("workspace_id,role").eq("user_id", userId),
    ),
  ]);
  const accountIds = Array.from(new Set(nextActions.map((a) => a.account_id))).slice(0, 300);
  const accounts = accountIds.length
    ? await read<TodayRows["accounts"][number]>(
        db.from("sales_accounts").select("id,name,stage").in("id", accountIds),
      )
    : [];
  return {
    userId,
    workspaces,
    nextActions,
    accounts,
    activities,
    tasks,
    contents,
    orgs,
    osTasks,
    stages,
    campaigns,
    goals,
    companies,
    roles,
  };
}
