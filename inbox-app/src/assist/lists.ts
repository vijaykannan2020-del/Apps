// How open things are sorted: what needs you today, what is late, what waits for someone else, and what is only worth knowing.
import { addDays, dayStart, isLate } from './bits';
import type { Task } from './store';

export type ListKey = 'today' | 'late' | 'waiting' | 'all' | 'know';
export type Step = { task: Task; i: number; what: string; at: number };
export const LIST: Record<ListKey, string> = { today: 'Today', late: 'Late', waiting: 'Waiting', all: 'All', know: 'Good to know' };
const byDue = (a: Task, b: Task) => (a.due || 9e15) - (b.due || 9e15);
export function buckets(tasks: Task[]) {
  const end = addDays(dayStart(), 1), open = tasks.filter(t => t.status === 'open'), know = open.filter(t => t.need === 'know'), real = open.filter(t => t.need !== 'know');
  const waiting = real.filter(t => t.waiting).sort(byDue), act = real.filter(t => !t.waiting), late = act.filter(isLate).sort(byDue);
  const today = act.filter(t => !isLate(t) && (t.due ? t.due < end : t.need !== 'attend' || !!t.ask)).sort(byDue), soon = act.filter(t => !isLate(t) && !!t.due && t.due >= end).sort(byDue);
  // A step of something later whose own day has come: "buy plates" today for Friday's party.
  const steps: Step[] = []; for (const t of act) if (!today.includes(t) && !late.includes(t)) (t.plan || []).forEach((p, i) => { if (p.at && !p.done && p.at < end) steps.push({ task: t, i, what: p.what, at: p.at }); });
  return { today, late, waiting, soon, know, steps, all: real.sort(byDue) };
}
