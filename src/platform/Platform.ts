/**
 * Everything the game needs from the site it is hosted on.
 * A portal build (CrazyGames, say) supplies its own version of this and changes nothing else.
 */
export interface Platform {
  /** Where the save lives. Throws when storage is blocked; the save code copes. */
  storage(): Pick<Storage, 'getItem' | 'setItem'>;
  /** The first frame is on screen. */
  ready(): void;
  /** The player is loading, driving, sailing or flying, or has stopped. Never called twice in a row with the same value. */
  playing(on: boolean): void;
  /** Something worth celebrating: three stars, a new level or an award. */
  happy(): void;
  /** Calls back with true when the page is hidden or the host wants the game held and silent, and false afterwards. */
  onHold(listener: (held: boolean) => void): void;
}
