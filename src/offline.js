// The page's side of the service worker, and asking the phone not to throw the orders away.
import { isLocal } from './clock.js';

const PATIENCE = 2000; // ms; a page that waits longer opens as the version it is

/** On localhost only with ?offline=1: a kept file would hide the change that was just made to it. */
export const worksOffline = ({ hostname, search }) => !isLocal(hostname) || new URLSearchParams(search).get('offline') === '1';

/** After the page has opened: it must not wait for this. container is navigator.serviceWorker, missing on plain http. */
export async function keepForOffline(container, address) {
  if (!container || !worksOffline(address)) return;
  try {
    await container.register(new URL('../service-worker.js', import.meta.url), { updateViaCache: 'none' });
  } catch {
    // The app works, only not without internet.
  }
}

/**
 * Before anything is on screen: a newer version that was fetched the last time starts now, and not while she writes.
 * Gives true when the page is loaded again for it.
 */
export async function startNewest(container, reload, patience = PATIENCE) {
  if (!container?.controller) return false;
  let timer;
  const enough = new Promise((resolve) => { timer = setTimeout(resolve, patience, false); });
  const takesOver = async () => {
    const waiting = (await container.getRegistration())?.waiting;
    if (!waiting) return false;
    const changed = new Promise((resolve) => container.addEventListener('controllerchange', () => resolve(true), { once: true }));
    const { port1, port2 } = new MessageChannel();
    const answer = new Promise((resolve) => { port1.onmessage = ({ data }) => resolve(data); });
    waiting.postMessage('take-over', [port2]);
    const yes = await Promise.race([answer, enough]);
    port1.close();
    return yes && changed;
  };
  try {
    const isNew = await Promise.race([takesOver(), enough]);
    if (isNew) reload();
    return isNew;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Asks once, and only when there is an order of her own to lose: some browsers show her a question for it.
 * storage is navigator.storage.
 */
export function createKeeper(storage) {
  let asked = false;
  return async function keep(orders) {
    if (asked || !storage?.persist || !orders.some((order) => !order.isExample)) return;
    asked = true;
    try {
      if (!(await storage.persisted?.())) await storage.persist();
    } catch {
      // Then the phone decides, as it did before.
    }
  };
}
