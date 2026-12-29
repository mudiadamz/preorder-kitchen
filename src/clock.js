// The only place that reads the real time. On localhost the address can set it, so that every screen can be checked:
//   ?now=2026-12-28T08:00        the clock stands still at that moment
//   ?now=2026-12-28T08:00&run=1  the clock starts there and goes on, also after a reload
//   ?fill=case-a                 the data to start from (see fills.js)
import { momentFromClock, momentOf, isDate, minuteFromInput } from './dates.js';

const KEPT = 'preorder-kitchen-clock';

export const isLocal = (hostname) => ['localhost', '127.0.0.1', '[::1]'].includes(hostname);

export function readAddress({ hostname, search }) {
  if (!isLocal(hostname)) return {};
  const asked = new URLSearchParams(search);
  const [date, time] = (asked.get('now') ?? '').split('T');
  const minute = minuteFromInput(time);
  return {
    now: isDate(date) && minute !== null ? momentOf(date, minute) : undefined,
    runs: asked.get('run') === '1',
    fill: asked.get('fill') ?? undefined,
  };
}

/** storage is sessionStorage: a reload goes on from the moment the clock began, another now= starts anew. */
export function createClock({ hostname, search }, { real = () => new Date(), storage } = {}) {
  const { now, runs } = readAddress({ hostname, search });
  if (now === undefined) return { now: () => momentFromClock(real()), stands: false };
  if (!runs) return { now: () => now, stands: true };

  let began = real().getTime();
  try {
    const kept = JSON.parse(storage?.getItem(KEPT) ?? 'null');
    if (kept?.now === now) began = kept.began;
    else storage?.setItem(KEPT, JSON.stringify({ now, began }));
  } catch {
    // No storage: the clock starts again with each load.
  }
  return { now: () => now + Math.floor((real().getTime() - began) / 60000), stands: false };
}
