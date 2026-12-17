// Presentation for a drill that has already been applied and saved.
import { drillPlayerAppearance } from '../../art/drillPlayer';
import { kitFromColors } from '../../art/match/kit';
import { DEFAULT_PLAYER_COLORS } from '../../config';
import type { GameState } from '../../core/state';
import type { DrillPreview } from '../../systems/drills';
import { PLAYER_ID } from '../../systems/fixtures';
import { button, el, openModal } from '../dom';
import { createDrillSceneActor, drillPixelRatio, type SceneActor } from './drillActor';
import { DRILL_DURATION_MS, DRILL_STILL_MS, DRILL_SCENE_HEIGHT, DRILL_SCENE_WIDTH, paintDrillScene } from './drillScenes';

export { createDrillSceneActor } from './drillActor';

function drillStage({ players }: DrillPreview, state: GameState) {
  const canvas = el('canvas', { attrs: { width: String(DRILL_SCENE_WIDTH * drillPixelRatio), height: String(DRILL_SCENE_HEIGHT * drillPixelRatio), 'aria-hidden': 'true' } });
  const context = canvas.getContext('2d');
  if (drillPixelRatio > 1) context?.scale(drillPixelRatio, drillPixelRatio);
  const stage = el('div', { class: 'nrl-drill-stage' }, canvas);
  stage.style.setProperty('--nrl-drill-cast', String(players.length));
  const kit = kitFromColors(state.league.clubs.find(c => c.id === PLAYER_ID)?.colors ?? DEFAULT_PLAYER_COLORS, PLAYER_ID);
  const actors = players.map(({ playerId, name }): SceneActor => {
    const label = el('span', { text: name, attrs: { 'data-drill-actor': playerId } });
    stage.append(label);
    const look = drillPlayerAppearance(playerId, state.squad.find(player => player.id === playerId));
    return context ? createDrillSceneActor(context, look, kit, x => {
      // Keep the names in the same left-to-right order as the players on the canvas.
      label.style.order = String(x);
    }) : () => undefined;
  });

  return { canvas, context, actors, stage };
}

/** Show the selected players in the receipt without starting a timer or delaying the gains. */
export function drillStill(preview: DrillPreview, state: GameState): HTMLCanvasElement {
  const { canvas, context, actors } = drillStage(preview, state);
  if (context) paintDrillScene(context, preview.drillId, actors, DRILL_STILL_MS[preview.drillId]);
  canvas.setAttribute('data-drill-still', preview.drillId);
  return canvas;
}

export function playDrillAnimation(preview: DrillPreview, title: string, state: GameState, onFinish: () => void): HTMLDivElement | null {
  const { drillId } = preview;
  if (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches) return null;

  const { stage, context, actors } = drillStage(preview, state);
  let timer: ReturnType<typeof setTimeout>;
  let frame = 0;
  const finish = () => { if (dialog.isConnected) onFinish(); };
  const skip = button('Skip', finish, { class: 'nrl-btn-outline' });
  skip.setAttribute('data-drill-skip', '');
  const dialog = el('div', {
    class: 'nrl-drill-animation',
    attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-label': title, 'data-drill-animation': drillId },
  }, el('div', { class: 'nrl-drill-animation-head' }, el('h2', { text: title }), skip), stage);
  const backdrop = openModal(dialog, {
    region: true,
    class: 'nrl-drill-animation-modal',
    onRemove: () => {
      clearTimeout(timer);
      cancelAnimationFrame(frame);
    },
  });
  backdrop.classList.add('nrl-drill-animation-backdrop');
  skip.focus();
  if (context) {
    context.imageSmoothingEnabled = false;
    const started = performance.now();
    const paint = (now: number) => {
      paintDrillScene(context, drillId, actors, Math.min(DRILL_DURATION_MS, Math.max(0, now - started)));
      frame = requestAnimationFrame(paint);
    };
    paint(started);
  }
  timer = setTimeout(finish, DRILL_DURATION_MS);
  return dialog;
}

export const DRILL_ANIMATION_CSS = `
.nrl-dialog-region.nrl-drill-animation-backdrop { z-index: 102; top: 0; bottom: 0; padding: calc(12px + var(--nrl-safe-t)) calc(12px + var(--nrl-safe-r)) calc(12px + var(--nrl-safe-b)) calc(12px + var(--nrl-safe-l)); }
.nrl-dialog-region .nrl-drill-animation-modal { width: min(100%, 512px); padding: 12px 16px; }
.nrl-drills-dialog .nrl-drill-still-heading { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.nrl-drill-still-heading canvas { width: min(37%, 144px); height: auto; border-radius: 4px; image-rendering: pixelated; }
.nrl-drill-animation { flex: 0 0 auto; }
.nrl-drill-animation-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 6px; position: sticky; top: 0; z-index: 1; background: var(--nrl-navy); }
.nrl-drill-animation-head h2 { margin: 0; font: 700 1.125rem var(--nrl-f-label); text-transform: uppercase; }
.nrl-drill-animation-head .nrl-btn { flex: none; min-height: 44px; }
.nrl-drill-stage { display: grid; grid-template-columns: repeat(var(--nrl-drill-cast), minmax(0, 1fr)); gap: 4px; border-radius: 8px; overflow: hidden; background: #608951; }
.nrl-drill-stage canvas { grid-column: 1 / -1; order: -1; display: block; width: 100%; height: auto; image-rendering: pixelated; }
.nrl-drill-stage [data-drill-actor] {
  padding: 2px 4px;
  border-radius: 3px;
  background: #14241eee;
  color: #fff6d7;
  overflow-wrap: anywhere;
  text-align: center;
  font: 600 0.875rem/1.25 var(--nrl-f-label);
}
`;
