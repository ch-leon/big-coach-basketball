// src/ui/titleArt.ts: the picture behind the title and New Club (#1723). The title only
// says what to show. The painter (src/scenes/titleScene.ts) is installed at boot, so the
// title still works, on its plain background, without one.
import type { GameState } from '../core/state';

export interface TitleScene {
  /** Behind the save slots: this career's colours and captain, or the opening club's. */
  slots(career?: GameState): void;
  /** Behind New Club: the ground in the colours picked so far, without the players. */
  setup(colors: readonly [string, string]): void;
  /** Back to the plain background. */
  clear(): void;
}
export type TitleArt = (overlay: HTMLElement) => TitleScene;

let art: TitleArt | undefined;

export function titleArt(): TitleArt | undefined {
  return art;
}

export function setTitleArt(mount?: TitleArt): void {
  art = mount;
}
