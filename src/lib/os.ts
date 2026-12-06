export type MissionStatus = "todo" | "doing" | "blocked" | "submitted" | "done";
export type Priority = "P0" | "P1" | "P2";
export type Mission = { id: string; org_id: string; title: string; pole: string; priority: Priority; due_on: string | null; expected: string; status: MissionStatus; evidence: string; blocker: string; assignee_id: string; project_id: string | null; sop_id: string | null; created_at: string };
export function rankMissions<T extends Pick<Mission, "id" | "priority" | "due_on" | "status" | "created_at">>(missions: T[], today: string): T[] {
  const score = (m: T) => (m.due_on && m.due_on < today ? 100 : 0) + ({P0:30,P1:20,P2:10}[m.priority]) + (m.due_on === today ? 40 : 0);
  return missions.filter(m => m.status === "todo" || m.status === "doing").sort((a,b) => score(b)-score(a) || (a.due_on ?? "9999-12-31").localeCompare(b.due_on ?? "9999-12-31") || a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id));
}
export function localDate(now = new Date()): string {
  return new Intl.DateTimeFormat("sv-SE", {timeZone:"Europe/Paris", year:"numeric",month:"2-digit",day:"2-digit"}).format(now);
}
export function dailyFocus(missions: Mission[], today: string, userId: string): Mission[] {
  return rankMissions(missions.filter(m => m.assignee_id === userId),today).slice(0,3);
}
export function canTransition(from: MissionStatus, to: MissionStatus, owner: boolean, evidence: string, blocker: string): boolean {
  if (to === "done") return owner && from === "submitted" && evidence.trim().length > 0;
  if (from === "submitted" || from === "done") return owner && to === "todo";
  if (to === "submitted") return ["todo","doing","blocked"].includes(from) && evidence.trim().length > 0;
  if (to === "blocked") return ["todo","doing"].includes(from) && blocker.trim().length > 0;
  return (from === "todo" && to === "doing") || (from === "blocked" && to === "doing");
}
export const POLES = ["Direction générale","Sales","Delivery","Growth","Customer Success","Finance & Operations","Product & Innovation"] as const;
