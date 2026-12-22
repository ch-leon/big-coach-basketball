import type { GameState } from './state';

// The one live GameState. A leaf module, so light systems (sponsors.ts) can read
// the career without importing state.ts and everything it pulls in. state.ts
// re-exports hasCareer/getState and is the only writer.

let state: GameState | null = null;

export function hasCareer(): boolean {
  return state !== null;
}

/** Throws if the game has not been initialised (prevents silent undefined). */
export function getState(): GameState {
  if (state === null) {
    throw new Error(
      'getState() called before initialisation — call createNewGame()/loadState() first',
    );
  }
  return state;
}

/** The current career, or null before one is created or loaded. */
export function peekState(): GameState | null {
  return state;
}

/** Only state.ts calls this (setState/loadState own the change events). */
export function putState(next: GameState): void {
  state = next;
}
