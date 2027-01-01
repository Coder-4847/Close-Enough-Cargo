import type { Platform } from './Platform';

/** A plain web page: GitHub Pages, or any other static host. */
export const web: Platform = {
  storage: () => window.localStorage,
  ready: () => undefined,
  playing: () => undefined,
  happy: () => undefined,
  onHold: (listener) => {
    document.addEventListener('visibilitychange', () => listener(document.hidden));
    // Phones can put a page away without the event above.
    window.addEventListener('pagehide', () => listener(true));
    window.addEventListener('pageshow', () => listener(document.hidden));
  },
};
