// A made-up indexedDB, as far as store.js uses it: versions, an upgrade that is whole or never was, and transactions
// that close by themselves once nothing is asked of them any more.
const failure = (name) => Object.assign(new Error(name), { name });

/** isBlocked: another page holds the data and does not let go. */
export function phoneStorage({ isBlocked = false } = {}) {
  const phone = { isFull: false }; // isFull: nothing that is written can be kept
  const databases = new Map(); // name -> { version, stores: Map of name -> { keyPath, records: Map } }

  function transactionOver(data, done) {
    const queue = [];
    let state = 'open';
    const transaction = {
      get objectStoreNames() { return [...data.stores.keys()]; }, // an upgrade adds to them
      objectStore: (name) => storeOver(data.stores.get(name)),
      abort() {
        if (state !== 'open') throw failure('InvalidStateError');
        state = 'aborted';
        setImmediate(done, false);
      },
    };
    function ask(work) {
      if (state !== 'open') throw failure('TransactionInactiveError');
      const request = {};
      queue.push(() => {
        request.result = work();
        request.onsuccess?.();
      });
      return request;
    }
    function storeOver({ keyPath, records }) {
      return {
        keyPath,
        get: (key) => ask(() => structuredClone(records.get(key))),
        getAll: () => ask(() => structuredClone([...records].sort(([a], [b]) => (a < b ? -1 : 1)).map(([, record]) => record))),
        clear: () => ask(() => records.clear()),
        put(value, key) {
          const copy = structuredClone(value); // refuses at once what cannot be stored
          return ask(() => void records.set(keyPath ? copy[keyPath] : key, copy));
        },
      };
    }
    function next() {
      if (state !== 'open') return;
      if (!queue.length) {
        state = 'done';
        return done(true);
      }
      queue.shift()();
      setImmediate(next);
    }
    setImmediate(next);
    return transaction;
  }

  const databaseOver = (name, draft) => ({
    objectStoreNames: { contains: (store) => draft.stores.has(store) },
    createObjectStore: (store, { keyPath = null } = {}) => void draft.stores.set(store, { keyPath, records: new Map() }),
    close() {},
    transaction(names, mode) {
      const copy = structuredClone(databases.get(name));
      const transaction = transactionOver(copy, (isWhole) => {
        const isDone = isWhole && !(phone.isFull && mode === 'readwrite');
        if (isWhole && !isDone) transaction.error = failure('QuotaExceededError');
        if (isDone && mode === 'readwrite') databases.set(name, copy);
        (isDone ? transaction.oncomplete : transaction.onabort)?.();
      });
      return transaction;
    },
  });

  return Object.assign(phone, {
    databases,
    open(name, version) {
      const request = {};
      const fail = (reason) => {
        request.error = failure(reason);
        request.onerror();
      };
      setImmediate(() => {
        const draft = structuredClone(databases.get(name)) ?? { version: 0, stores: new Map() };
        if (version < draft.version) return fail('VersionError');
        request.result = databaseOver(name, draft);
        if (version === draft.version) return request.onsuccess();
        if (isBlocked) return request.onblocked();
        const oldVersion = draft.version;
        draft.version = version;
        request.transaction = transactionOver(draft, (isDone) => {
          if (!isDone) return fail('AbortError');
          databases.set(name, draft);
          request.onsuccess();
        });
        request.onupgradeneeded({ oldVersion, newVersion: version });
      });
      return request;
    },
  });
}
