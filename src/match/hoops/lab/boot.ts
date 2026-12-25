// src/match/hoops/lab/boot.ts — `/#hooplab`: boot straight into the basketball match lab,
// past the title and the club game. The URL hash carries the seed, the two lab sides and
// (from a Flag code) the tick, so a link reproduces a moment exactly. Loaded by main.ts
// in its own chunk: a player's first load never fetches it. Unlike the rugby league lab
// it does not ask for landscape: M1's question is whether it reads upright on a phone.
import Phaser from 'phaser';
import { bus } from '../../../core/events';
import { installAudioUnlock, type AudioEngine } from '../../../fx/audio';
import { ensureStyles, getRoot } from '../../../ui/dom';
import { initToasts } from '../../../ui/toasts';
import { densityScaleConfig, trackDensity } from '../../../world/density';
import { hashQuery, knobsText } from '../../lab/runControl';
import { bootStarLab, starEvent } from '../allstar/lab';
import { applyHoops, checkHoops } from '../knobs';
import { HoopsScene, HOOPS_SCENE_KEY, type HoopsSceneData } from '../view/hoopsScene';
import { HoopLabController, parseHoopLabHash, type HoopLabParams } from './controller';
import { Watch } from '../highlights/watch';
import { FullTimeCard } from '../view/summary';
import { boardColours, labKits } from '../view/colours';
import { colourBoards, Scoreboard } from '../view/scoreboard';
import { dressSides } from '../view/art/look';
import { aboveTicker, Ticker } from '../view/ticker';
import { Commentary } from '../words/commentary';
import { BannerStrip } from '../view/banners';
import { ScoutCard } from '../view/scoutCard';
import { scoutReport } from '../insight/scout';
import { parseTeamId } from '../sheets';
import { clubSides } from '../words/clubs';
import { HoopLabPanel } from './panel';
import { SoundBooth } from '../sound/booth';
import { readMuted, writeMuted } from '../sound/mute';
import { SoundPlayer } from '../sound/player';

/** How long the picture takes to come up after a cut, ms. */
const CUT_MS = 220;

export function bootHoopLab(): void {
  ensureStyles();
  initToasts(getRoot());
  // An All-Star contest in place of a match (allstar/lab.ts).
  const asked = hashQuery(location.hash);
  const star = starEvent(asked.get('star'));
  if (star) return bootStarLab(star, Number(asked.get('seed')) || 1);
  const notify = (text: string): void => bus.emit('ui:notify', { text, kind: 'info' });
  let game: Phaser.Game | null = null;
  let panel: HoopLabPanel | null = null;
  let board: Scoreboard | null = null;
  let card: FullTimeCard | null = null;
  let ticker: Ticker | null = null;
  let words: Commentary | null = null;
  let strip: BannerStrip | null = null;
  let scout: ScoutCard | null = null;
  let undoKnobs: (() => void) | null = null;
  const sound = new SoundPlayer(readMuted());
  const booth = new SoundBooth(sound);
  // The rugby match's unlock: the first tap opens it, and it wakes again after a call or the lock screen.
  // It is typed for the AudioEngine but asks only for resume, running and onStalled.
  installAudioUnlock(sound as unknown as Pick<AudioEngine, 'resume' | 'running' | 'onStalled'> as AudioEngine, window, document);
  // No frames run behind another tab, so nothing would tell the crowd to stop.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) sound.hush();
  });
  const mute = {
    get muted(): boolean {
      return sound.muted;
    },
    toggle(): void {
      sound.setMuted(!sound.muted);
      writeMuted(sound.muted);
    },
    hush: (): void => sound.hush(),
  };

  const scene = (): HoopsScene | null => (game?.scene.getScene(HOOPS_SCENE_KEY) as HoopsScene | null) ?? null;
  // Up from black at each cut, so a jump from one end to the other reads as one.
  const watch = new Watch(() => scene()?.cameras?.main?.fadeIn(CUT_MS), () => card?.reopen());

  const start = (asked: HoopLabParams): void => {
    const { knobs, ...rest } = asked;
    let params = asked;
    // Knob overrides from the URL (`knobs=`), put back before every restart.
    undoKnobs?.();
    undoKnobs = null;
    if (knobs) {
      const bad = checkHoops(knobs);
      if (bad.length) {
        // Not played, so not in the address or a Flag either.
        params = rest;
        notify(`Knobs ignored: ${bad.join('; ')}`);
      } else {
        undoKnobs = applyHoops(knobs);
        notify(`Knobs: ${knobsText(knobs)}`);
      }
    }
    const kits = labKits(parseTeamId(params.home).id, parseTeamId(params.away).id);
    dressSides(kits);
    colourBoards(boardColours(kits));
    // Before the controller, which plays its way to a tick in the address.
    strip?.destroy();
    const n = (strip = new BannerStrip());
    const said = (words = new Commentary(params.seed));
    const ctrl = new HoopLabController(params, (r) => {
      // The dunk reel isn't a match: nobody calls it, counts it or picks highlights from it.
      if (params.reel) return;
      n.read(r.cur, !watch.skipping);
      said.hear(r.cur, !watch.skipping, n.tallied);
    });
    panel?.destroy();
    const p = new HoopLabPanel(ctrl, { restart: start, notify, sound: mute, watch });
    panel = p;
    board?.destroy();
    const b = (board = new Scoreboard());
    card?.destroy();
    const { home, away } = clubSides(params.home, params.away);
    const c = (card = new FullTimeCard(() => start({ ...params, seed: ctrl.seed + 1, tick: 0, note: '' }), { issue: ctrl.seed, ratings: { home: home.rating, away: away.rating } }));
    ticker?.destroy();
    const t = (ticker = new Ticker());
    scout?.destroy();
    const q = (scout = new ScoutCard(away.name, scoutReport(home, away), () => ctrl.play(), !params.reel));
    booth.reset();
    watch.open(params.reel ? null : ctrl);
    history.replaceState(null, '', ctrl.address());
    const data: HoopsSceneData = { controller: ctrl, onLayout: (l) => {
      for (const x of [p, b, t, q]) x.place(l);
      // The card and the banners stop short of the ticker.
      for (const x of [c, n]) x.place(aboveTicker(l));
    } };
    if (!game) {
      game = new Phaser.Game({
        type: Phaser.AUTO,
        parent: 'game-root',
        backgroundColor: '#22283a',
        // The art is pixel art at whole canvas pixels: sampled nearest, never smoothed.
        pixelArt: true,
        roundPixels: true,
        scale: densityScaleConfig(),
        scene: [],
      });
      trackDensity(game);
      game.events.on(Phaser.Core.Events.POST_STEP, (_time: number, delta: number) => {
        const r = panel?.sync();
        if (!r) return;
        // Heard from the scene's own stage, so a bounce sounds on the frame that shows it.
        booth.frame(r, scene()?.['stage'], delta / 1000);
        board?.sync(r.cur);
        card?.sync(r.cur, r.history);
        // Back at the tip, where no tick is stepped: nothing has been said.
        if (r.tick === 0) words?.reset();
        ticker?.sync(words?.calls ?? [], r.speed);
        strip?.sync(r.cur);
        scout?.sync(r);
        watch.frame();
      });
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
