// Answers off the main thread: the answer first, then each suggestion as it is found. A new question stops the old
// one between two schedules, it does not only hide its result.
import { answering, rearrange } from './answer.js';
import { advising, advisingLate, soonest } from './advice.js';
import { answeringList } from './fit-list.js';
import { openKitchen } from './kitchen.js';
import { findingRoom } from './room.js';

const STOPPED = Symbol('stopped');

/**
 * Works in a worker, in a page without module workers, and in a test. pause lets a new question come in.
 * kind: 'fit' (the first screen) and 'form' (an order being written) ask whether an order fits, each stopping only its
 * own older question; 'late' asks it for an order that was agreed on, and looks for a later hour too; 'list' asks it for a pasted list; 'soonest' the first date; 'room' how much a date still has room for; 'replan' the schedule after a change.
 */
export function createDesk(post, pause) {
  const latest = {};

  return async function handle({ id, kind, data, state, order, orders }) {
    latest[kind] = id;
    if (kind === 'fit') latest.soonest = id; // another question: its "soonest" is out of date too
    const run = async (steps, found = () => {}) => {
      for (;;) {
        const { done, value } = steps.next();
        if (done) return value;
        if (value) found(value);
        await pause();
        if (latest[kind] !== id) return STOPPED;
      }
    };

    const kitchen = openKitchen(data);
    if (kind === 'replan') return post({ id, type: 'planned', result: rearrange(kitchen, state) });
    if (kind === 'soonest') {
      const result = await run(soonest(kitchen, state, order));
      if (result !== STOPPED) post({ id, type: 'soonest', result });
      return;
    }
    if (kind === 'room') {
      const reason = await run(findingRoom(kitchen, state, orders), (found) => post({ id, type: 'room', result: found }));
      if (reason !== STOPPED) post({ id, type: 'done', result: reason });
      return;
    }
    const result = await run(kind === 'list' ? answeringList(kitchen, state, orders) : answering(kitchen, state, order));
    if (result === STOPPED) return;
    post({ id, type: 'answer', result });
    if (result.say === 'no') {
      const end = await run((kind === 'late' ? advisingLate : advising)(kitchen, state, order), (suggestion) => post({ id, type: 'suggestion', suggestion }));
      if (end === STOPPED) return;
    }
    post({ id, type: 'done' });
  };
}

/** A turn of the event loop, without the 4 ms that nested timeouts get. */
export function createPause() {
  const { port1, port2 } = new MessageChannel();
  const waiting = [];
  port1.onmessage = () => waiting.shift()();
  return () => new Promise((resolve) => {
    waiting.push(resolve);
    port2.postMessage(null);
  });
}

if (typeof WorkerGlobalScope !== 'undefined' && globalThis instanceof WorkerGlobalScope) {
  const handle = createDesk((message) => globalThis.postMessage(message), createPause());
  globalThis.onmessage = ({ data }) => handle(data);
}
