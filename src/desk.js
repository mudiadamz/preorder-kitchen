// The page's side of the planner: asks the worker, or works in the page where module workers do not exist.
import { createDesk, createPause } from './planner-worker.js';

/** ask(kind, question, on): on = { answer, suggestion, done, soonest, room, planned, failed }. Only the last question of a kind is heard. */
export function openDesk() {
  let last = 0;
  const heard = {};
  const listeners = new Map();
  const hear = ({ id, type, result, suggestion }) => {
    const { kind, on } = listeners.get(id) ?? {};
    if (!on || heard[kind] !== id) return;
    on[type]?.(result ?? suggestion ?? null);
    if (['done', 'soonest', 'planned'].includes(type)) listeners.delete(id);
  };
  const fail = () => {
    for (const { on } of listeners.values()) on.failed?.();
    listeners.clear();
  };

  let send;
  const workHere = () => {
    const handle = createDesk(hear, createPause());
    send = (message) => handle(message).catch(fail);
  };
  try {
    const worker = new Worker(new URL('./planner-worker.js', import.meta.url), { type: 'module' });
    let works = false;
    let waiting = [];
    worker.onmessage = ({ data }) => { works = true; hear(data); };
    worker.onerror = () => {
      if (works) return fail();
      workHere(); // the worker never started: do again what it was asked
      waiting.forEach((message) => send(message));
    };
    send = (message) => {
      if (!works) waiting = [...waiting.filter((one) => one.kind !== message.kind), message];
      worker.postMessage(message);
    };
  } catch {
    workHere();
  }

  return {
    ask(kind, question, on) {
      const id = ++last;
      heard[kind] = id;
      if (kind === 'fit') heard.soonest = id;
      for (const [old, listener] of listeners) if (heard[listener.kind] !== old) listeners.delete(old);
      listeners.set(id, { kind, on });
      send({ id, kind, ...question });
    },
    /** Forget what was asked: the question on screen cannot be answered now. */
    forget(kind = 'fit') {
      heard[kind] = ++last;
      if (kind === 'fit') heard.soonest = last;
      for (const [old, listener] of listeners) if (heard[listener.kind] !== old) listeners.delete(old);
    },
  };
}
