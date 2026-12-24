// src/labs/labAddress.ts — the basketball match lab's address, apart from the lab itself so that
// main.ts can ask about it without loading the lab's chunk.

/** `#hooplab`, alone or with a moment after it (`#hooplab?seed=7&tick=260`, `#hooplab?reel=all`). */
export const isHoopLabAddress = (hash: string): boolean => hash === '#hooplab' || hash.startsWith('#hooplab?');

/**
 * Does going from one address to the other swap the club game for the lab, or back? The page
 * boots one of them, so a lab link opened in the club's own tab (which changes only the
 * hash, and so loads nothing) needs a reload.
 */
export const crossesToLab = (from: string, to: string): boolean =>
  isHoopLabAddress(new URL(from).hash) !== isHoopLabAddress(new URL(to).hash);
