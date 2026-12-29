// Everything stays on this phone, in IndexedDB. Where that is refused (private mode) the app works on from memory.
import { STEPS, migratePhone, versionAfter } from './migrations.js';

const NAME = 'preorder-kitchen';
const AHEAD = 1; // the database counts one further than the data in it: it had a version before the first backup
export const LISTS = ['tools', 'menus', 'ingredients', 'orders', 'buyers', 'ready', 'timings', 'stockMoves', 'seasons', 'shoppingExtras'];
export const SINGLES = ['settings', 'plan'];
const ASIDE = 'beforeRestore'; // what a restored file took the place of
const ONLY = 'only'; // the key of a store with one record
const REVISION = 'revision'; // a key beside what was set aside: it counts the writes, so that a page knows when another one wrote

const settled = (request) => new Promise((resolve, reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

/** Her data is on this phone, and this page cannot use it. An empty kitchen instead would look as if it was gone. */
export class OutOfReach extends Error {}

/** Another page of the app wrote since this one read: what this one holds is old, and must not go over it. */
export class ChangedElsewhere extends Error {}

function open(steps) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(NAME, versionAfter(steps) + AHEAD);
    let hadData = false;
    request.onupgradeneeded = ({ oldVersion }) => {
      hadData = oldVersion > 0;
      const missing = (name) => !request.result.objectStoreNames.contains(name);
      for (const name of LISTS.filter(missing)) request.result.createObjectStore(name, { keyPath: 'id' });
      for (const name of [...SINGLES, ASIDE].filter(missing)) request.result.createObjectStore(name);
      if (hadData) upgrade(request.transaction, oldVersion - AHEAD, steps);
    };
    request.onsuccess = () => resolve(request.result);
    // VersionError: a newer app was here, and this page is an old one.
    request.onerror = () => reject(hadData || request.error.name === 'VersionError' ? new OutOfReach(request.error.name) : request.error);
    request.onblocked = () => reject(new OutOfReach('blocked'));
  });
}

/** Everything goes to the new shape in the one transaction that also raises the version, or nothing does. */
async function upgrade(transaction, from, steps) {
  try {
    // What is there, not what this app knows: a step may need a store that is no longer used.
    const kept = await Promise.all([...transaction.objectStoreNames].map(async (name) => {
      const store = transaction.objectStore(name);
      return [name, store.keyPath ? inPlace(await settled(store.getAll())) : await settled(store.get(ONLY))];
    }));
    const { [ASIDE]: before, ...stores } = Object.fromEntries(kept);
    const next = migratePhone({ stores, aside: before }, from, steps);
    replace(transaction, { ...Object.fromEntries([...LISTS, ...SINGLES].map((name) => [name, next.stores[name]])), [ASIDE]: next.aside });
  } catch (error) {
    console.error(error);
    try {
      transaction.abort();
    } catch {
      // It was given up already.
    }
  }
}

function replace(transaction, changes) {
  for (const [name, value] of Object.entries(changes)) {
    const store = transaction.objectStore(name);
    store.clear();
    if (LISTS.includes(name)) for (const record of placed(value)) store.put(record);
    else if (value !== undefined) store.put(value, ONLY);
  }
}

// IndexedDB gives records back by id. A list keeps the order it was written in: her first menu stays the first.
export const placed = (list) => list.map((record, place) => ({ ...record, place }));
export const inPlace = (list) => [...list].sort((a, b) => (a.place ?? Infinity) - (b.place ?? Infinity) || 0).map(({ place, ...record }) => record);

/**
 * { kept, read(), aside(), write(changes), isBehind() }; kept is false when nothing outlives the page. Data of an older app is
 * brought up to date first; throws OutOfReach when there is data that this page cannot use. steps: others, for the tests.
 */
export async function openStore({ steps = STEPS } = {}) {
  let database;
  try {
    database = await open(steps);
  } catch (error) {
    if (error instanceof OutOfReach) throw error;
    return memoryStore();
  }
  let isAway = false; // a newer app took the data over
  database.onversionchange = () => {
    isAway = true;
    database.close();
  };
  const revisionNow = async () => (await settled(database.transaction(ASIDE).objectStore(ASIDE).get(REVISION))) ?? 0;
  let revision = await revisionNow();
  return {
    kept: true,

    /** All stores as one object: lists as arrays, settings and plan as a record or undefined. */
    async read() {
      const transaction = database.transaction([...LISTS, ...SINGLES]);
      const asked = [
        ...LISTS.map((name) => [name, settled(transaction.objectStore(name).getAll()).then(inPlace)]),
        ...SINGLES.map((name) => [name, settled(transaction.objectStore(name).get(ONLY))]),
      ];
      return Object.fromEntries(await Promise.all(asked.map(async ([name, value]) => [name, await value])));
    },

    /** { at, stores, print } from the last restore, or undefined; written as `beforeRestore`. */
    aside: () => settled(database.transaction(ASIDE).objectStore(ASIDE).get(ONLY)),

    /** Replaces the named stores, all of them or none; never over what another page wrote (ChangedElsewhere). */
    write(changes) {
      return new Promise((resolve, reject) => {
        if (isAway) throw new ChangedElsewhere();
        const transaction = database.transaction([...new Set([...Object.keys(changes), ASIDE])], 'readwrite');
        const aside = transaction.objectStore(ASIDE);
        const before = revision;
        let why;
        transaction.oncomplete = () => resolve();
        transaction.onabort = () => { // also when the phone is full
          if (!(why instanceof ChangedElsewhere)) revision = before;
          reject(why ?? transaction.error);
        };
        const asked = aside.get(REVISION);
        asked.onsuccess = () => {
          try {
            if ((asked.result ?? 0) !== revision) throw new ChangedElsewhere();
            replace(transaction, changes);
            aside.put(revision + 1, REVISION);
            revision += 1;
          } catch (error) { // or a record that cannot be stored: without this the stores emptied so far would stay empty
            why = error;
            transaction.abort();
          }
        };
      });
    },

    /** Whether another page wrote since; also when the phone closed the data behind her back. Then only opening the page anew helps. */
    async isBehind() {
      try {
        return isAway || (await revisionNow()) !== revision;
      } catch {
        return true;
      }
    },
  };
}

function memoryStore() {
  const stores = Object.fromEntries(LISTS.map((name) => [name, []]));
  return {
    kept: false,
    read: async () => structuredClone(stores),
    aside: async () => structuredClone(stores[ASIDE]),
    write: async (changes) => void Object.assign(stores, structuredClone(changes)),
    isBehind: async () => false,
  };
}

export const emptyStores = () => ({ ...Object.fromEntries(LISTS.map((name) => [name, []])), settings: undefined, plan: undefined });
