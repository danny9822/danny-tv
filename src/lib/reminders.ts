import { getState, setState, type Reminder } from './store';
import { Power } from '../platform/power';

export const reminderId = (listId: string, chId: string, start: number) => `${listId}:${chId}:${start}`;
/** koliko prije početka se javlja */
export const LEAD = { remind: 60e3, switch: 20e3 } as const;
export const dueAt = (r: Reminder) => r.start - LEAD[r.mode];

/** Android nas javi u to vrijeme i kad je otvorena druga aplikacija */
export function arm() {
  const next = getState().reminders.filter((r) => dueAt(r) > Date.now()).sort((a, b) => dueAt(a) - dueAt(b))[0];
  Power?.setAlarm(next ? dueAt(next) : 0, next?.mode === 'switch', next ? `${next.title}, ${next.chName}, počinje ${next.mode === 'remind' ? 'za minutu' : 'sada'}` : '');
}
export function saveReminder(r: Reminder) {
  setState((s) => ({ reminders: [...s.reminders.filter((x) => x.id !== r.id), r].sort((a, b) => a.start - b.start) }));
  arm();
}
export function dropReminder(id: string) {
  setState((s) => ({ reminders: s.reminders.filter((x) => x.id !== id) }));
  arm();
}
/** Prvi koji je na redu; propušteni se brišu */
export function takeDue(now = Date.now()): Reminder | undefined {
  const all = getState().reminders;
  const old = all.filter((r) => r.stop <= now);
  if (old.length) setState({ reminders: all.filter((r) => r.stop > now) });
  return all.find((r) => r.stop > now && dueAt(r) <= now);
}
