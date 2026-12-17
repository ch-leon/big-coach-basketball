// src/match/hoops/lab/boot.ts — `/#hooplab`: boot straight into the basketball match lab,
// past the title and the club game. The URL hash carries the seed, the two lab sides and
// (from a Flag code) the tick, so a link reproduces a moment exactly. Loaded by main.ts
// in its own chunk: a player's first load never fetches it. Unlike the rugby league lab
// it does not ask for landscape: M1's question is whether it reads upright on a phone.
import Phaser from 'phaser';
import { bus } from '../../../core/events';
import { ensureStyles, getRoot } from '../../../ui/dom';
import { initToasts } from '../../../ui/toasts';
import { densityScaleConfig, trackDensity } from '../../../world/density';
import { knobsText } from '../../lab/runControl';
import { applyHoops, checkHoops } from '../knobs';
import { HoopsScene, HOOPS_SCENE_KEY, type HoopsSceneData } from '../view/hoopsScene';
import { HoopLabController, parseHoopLabHash, type HoopLabParams } from './controller';
import { HoopLabPanel } from './panel';

export function bootHoopLab(): void {
  ensureStyles();
  initToasts(getRoot());
  const notify = (text: string): void => bus.emit('ui:notify', { text, kind: 'info' });
  let game: Phaser.Game | null = null;
  let panel: HoopLabPanel | null = null;
  let undoKnobs: (() => void) | null = null;

  const start = (params: HoopLabParams): void => {
    // Knob overrides from the URL (`knobs=`), put back before every restart.
    undoKnobs?.();
    undoKnobs = null;
    if (params.knobs) {
      const bad = checkHoops(params.knobs);
      if (bad.length) notify(`Knobs ignored: ${bad.join('; ')}`);
      else {
        undoKnobs = applyHoops(params.knobs);
        notify(`Knobs: ${knobsText(params.knobs)}`);
      }
    }
    const ctrl = new HoopLabController(params);
    panel?.destroy();
    const p = new HoopLabPanel(ctrl, { restart: start, notify });
    panel = p;
    history.replaceState(null, '', ctrl.address());
    const data: HoopsSceneData = { controller: ctrl, onLayout: (l) => p.place(l) };
    if (!game) {
      game = new Phaser.Game({
        type: Phaser.AUTO,
        parent: 'game-root',
        backgroundColor: '#22283a',
        antialias: true,
        scale: densityScaleConfig(),
        scene: [],
      });
      trackDensity(game);
      game.events.on(Phaser.Core.Events.POST_STEP, () => panel?.sync());
      game.scene.add(HOOPS_SCENE_KEY, HoopsScene, true, data);
    } else {
      game.scene.stop(HOOPS_SCENE_KEY);
      game.scene.start(HOOPS_SCENE_KEY, data);
    }
    // Dev hook for lab automation and Flag debugging (the lab is a dev page).
    (window as unknown as { __hooplab?: unknown }).__hooplab = { game, ctrl };
  };

  start(parseHoopLabHash(location.hash));
}
