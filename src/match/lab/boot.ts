// src/match/lab/boot.ts — `/#lab`: boot straight into the match lab (BAK-207
// §4), bypassing the title flow and the club game. The URL hash carries the
// teams, seed and (from a Flag code) the tick, so a lab link reproduces a
// moment exactly.
import type { ScuffleRecord } from '../league/scuffle';
import Phaser from 'phaser';
import type { PlayerArt } from '../../labs/playerArt';
import { bus } from '../../core/events';
import { initLandscapeGuard, sleepLoopIfPortrait } from '../../ui/orientation';
import { densityScaleConfig, trackDensity } from '../../world/density';
import { ensureStyles, getRoot } from '../../ui/dom';
import { initToasts } from '../../ui/toasts';
import { LiveSim } from '../league/live';
import { CornerScrumMatch } from './cornerScrum';
import { LabController, labHash, parseLabHash, type LabParams } from './controller';
import { knobsText } from './runControl';
import { applyTuning, checkTuning } from '../league/tuning';
import { LabPanel } from './panel';
import { LabScene, type LabSceneData } from './scene';
import { DEFAULT_AWAY, DEFAULT_HOME, LAB_CLUBS, labSheet, withPlays } from './sheets';
import { DEFAULT_TACTICS, tacticsLabel } from '../league/presets';
import { LEGS_ENERGY } from '../league/fatigue';

const SCENE_KEY = 'Lab';

export function bootLab(art?: PlayerArt): void {
  ensureStyles();
  let game: Phaser.Game | null = null;
  let blocked = false;
  initLandscapeGuard({
    onBlock: () => {
      blocked = true;
      game?.loop.sleep();
    },
    onUnblock: () => {
      blocked = false;
      game?.loop.wake();
    },
  });

  initToasts(getRoot());
  const notify = (text: string): void => bus.emit('ui:notify', { text, kind: 'info' });

  let panel: LabPanel | null = null;
  // Knob overrides from the URL (`knobs=`): put back before every restart, so a match never inherits the last one's.
  let undoKnobs: (() => void) | null = null;
  const start = (params: LabParams): void => {
    undoKnobs?.();
    undoKnobs = null;
    let knobNote = '';
    if (params.knobs) {
      const bad = checkTuning(params.knobs);
      if (bad.length) notify(`Knobs ignored: ${bad.join('; ')}`);
      else {
        undoKnobs = applyTuning(params.knobs);
        knobNote = ` · knobs: ${knobsText(params.knobs)}`;
      }
    }
    const home = labSheet(params.home, params.traits, params.tactics.home);
    const away = labSheet(params.away, params.traits, params.tactics.away);
    const Match = params.scrum === 'corner' ? CornerScrumMatch : LiveSim;
    const scuffles: ScuffleRecord | undefined = params.knobs?.['scuffle.on'] ? { mode: 'occasional' } : undefined;
    const ctrl = new LabController(
      (h, a, seed, traits, tactics, legs, bench, weather, calls) => {
        // Each new match starts without the last one's scuffle result.
        if (scuffles) delete scuffles.decision;
        return new Match(withPlays({ ...labSheet(h, traits, tactics.home), rotation: bench }, params.plays), withPlays({ ...labSheet(a, traits, tactics.away), rotation: bench }, params.plays), seed, { touchJudges: true, ...(scuffles ? {scuffles} : {}), energy: LEGS_ENERGY[legs], weather, calls, ...(params.ai ? { aiCoach: ['home', 'away'] as ('home' | 'away')[] } : {}), ...(params.final ? { goldenPoint: true } : {}) });
      },
      params,
      art?.onStep,
    );
    const data: LabSceneData = { home, away, controller: ctrl, ...(scuffles ? {scuffles} : {}), weather: params.weather ?? 'clear' };
    if (art) data.createView = art.createView;
    panel?.destroy();
    const styles = `${home.name}: ${tacticsLabel(home.tactics ?? DEFAULT_TACTICS)} · ${away.name}: ${tacticsLabel(away.tactics ?? DEFAULT_TACTICS)}${knobNote}`;
    panel = new LabPanel(ctrl, LAB_CLUBS, { restart: start, notify, ...(art?.controls ? { art: art.controls } : {}) }, styles);
    history.replaceState(null, '', labHash(params));
    if (!game) {
      game = new Phaser.Game({
        type: Phaser.AUTO,
        parent: 'game-root',
        backgroundColor: '#1a1a2e',
        pixelArt: true,
        roundPixels: true,
        scale: densityScaleConfig(), // #627: at the screen's pixel density, like the club game
        scene: [],
      });
      trackDensity(game);
      // Same as the club boot: a lab link opened upright must pause once the
      // loop has started, not on `ready` (that sleep is a no-op, #315).
      sleepLoopIfPortrait(game, () => blocked);
      game.events.on(Phaser.Core.Events.POST_STEP, () => panel?.sync());
      game.scene.add(SCENE_KEY, LabScene, true, data);
    } else {
      game.scene.stop(SCENE_KEY);
      game.scene.start(SCENE_KEY, data);
    }
    // Dev hook for lab automation and Flag debugging (the lab is a dev page).
    (window as unknown as { __lab?: unknown }).__lab = { game, ctrl };
  };

  start(parseLabHash(location.hash, { home: DEFAULT_HOME, away: DEFAULT_AWAY }));
}
