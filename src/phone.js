// What kind of phone this is, and whether the app stands on its home screen.

const isApple = () => /iPhone|iPad/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const isInstalled = () => Boolean(navigator.standalone) || matchMedia('(display-mode: standalone)').matches;

/** Safari forgets a page that is not opened for a week, unless it stands on the home screen. */
export const isFragile = () => isApple() && !isInstalled();

/**
 * How she can put it on her home screen: 'ask' (the browser has a question for it), 'steps' (an iPhone: she does it
 * herself), or null. offer: the browser's own question, see index.html.
 */
export function wayToInstall(offer) {
  if (isInstalled()) return null;
  if (offer) return 'ask';
  return isApple() ? 'steps' : null;
}

const SEEN = 'preorder-kitchen-install'; // of this phone, not of her data: a backup does not carry it

/** Whether she was invited before; without storage only this page remembers it. */
export function openMemory(storage) {
  let seen = false;
  try {
    seen = storage()?.getItem(SEEN) === 'seen';
  } catch {
    // Then it is asked once a visit.
  }
  return {
    isSeen: () => seen,
    see() {
      seen = true;
      try {
        storage()?.setItem(SEEN, 'seen');
      } catch {
        // As above.
      }
    },
  };
}
