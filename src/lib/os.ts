export type MissionStatus = "todo" | "doing" | "blocked" | "submitted" | "done";
export type Priority = "P0" | "P1" | "P2";
export type Mission = { id: string; org_id: string; title: string; pole: string; priority: Priority; due_on: string | null; expected: string; status: MissionStatus; evidence: string; blocker: string; assignee_id: string; project_id: string | null; sop_id: string | null; created_at: string; effort_minutes?: number; depends_on?: string | null; checked_steps?: number[]; dependency_ready?: boolean; run_control_state?: 'active'|'paused'; execution_sop_snapshot?: {id:string;org_id:string;title:string;pole:string;steps:string;version:number;created_at:string}|null };
export function rankMissions<T extends Pick<Mission, "id" | "priority" | "due_on" | "status" | "created_at">>(missions: T[], today: string): T[] {
  const score = (m: T) => (m.due_on && m.due_on < today ? 100 : 0) + ({P0:30,P1:20,P2:10}[m.priority]) + (m.due_on === today ? 40 : 0);
  return missions.filter(m => m.status === "todo" || m.status === "doing").sort((a,b) => score(b)-score(a) || (a.due_on ?? "9999-12-31").localeCompare(b.due_on ?? "9999-12-31") || a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id));
}
export function localDate(now = new Date()): string {
  return new Intl.DateTimeFormat("sv-SE", {timeZone:"Europe/Paris", year:"numeric",month:"2-digit",day:"2-digit"}).format(now);
}
export function dailyFocus(missions: Mission[], today: string, userId: string, capacityMinutes = 180): Mission[] {
  const ready = missions.filter(m => m.assignee_id === userId && (!m.depends_on || m.dependency_ready === true || missions.some(d=>d.id===m.depends_on&&d.status==="done")));
  const sorted = rankMissions(ready,today);
  const chosen: Mission[]=[]; let remaining=Math.max(0,capacityMinutes);
  for(const m of sorted){
    if(chosen.length===3)break;
    const effort=m.effort_minutes??60;
    if(effort<=remaining){chosen.push(m);remaining-=effort;}
  }
  return chosen;
}
export function sopSteps(steps:string):string[]{return steps.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);}
export function executionReview(missions:Mission[],today:string,userId?:string){
  const visible=userId?missions.filter(m=>m.assignee_id===userId):missions;
  const open=visible.filter(m=>m.status!=="done");
  return {total:visible.length,validated:visible.length-open.length,open:open.length,overdue:open.filter(m=>m.due_on&&m.due_on<today),blocked:open.filter(m=>m.status==="blocked"),awaiting:open.filter(m=>m.status==="submitted"),openMinutes:open.reduce((n,m)=>n+(m.effort_minutes??60),0)};
}
export function weekBounds(today:string):{start:string;end:string}{
  const date=new Date(today+"T12:00:00Z");
  date.setUTCDate(date.getUTCDate()-((date.getUTCDay()+6)%7));
  const start=date.toISOString().slice(0,10);
  date.setUTCDate(date.getUTCDate()+6);
  return {start,end:date.toISOString().slice(0,10)};
}
export function canTransition(from: MissionStatus, to: MissionStatus, owner: boolean, evidence: string, blocker: string): boolean {
  if (to === "done") return owner && from === "submitted" && evidence.trim().length > 0;
  if (from === "submitted" || from === "done") return owner && to === "todo";
  if (to === "submitted") return ["todo","doing","blocked"].includes(from) && evidence.trim().length > 0;
  if (to === "blocked") return ["todo","doing"].includes(from) && blocker.trim().length > 0;
  return (from === "todo" && to === "doing") || (from === "blocked" && to === "doing");
}
export const POLES = ["Direction générale","Sales","Delivery","Growth","Customer Success","Finance & Operations","Product & Innovation"] as const;
