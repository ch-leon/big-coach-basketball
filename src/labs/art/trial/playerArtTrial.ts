import Phaser from 'phaser';
import { setHonoursCaptainRenderer } from '../../../ui/honoursArt';
import { honoursCaptainRenderer } from './honoursCaptain';
import { setKitPreviewArt } from '../../../art/kitPreview';
import { kitPreviewRenderer } from './kitPreview';
import type { MatchArt } from '../../../scenes/MatchScene';
import { getState } from '../../../core/state';
import { LiveView } from '../../../match/view/liveView';
import { el } from '../../../ui/dom';
import { DEFAULTS } from './tiles';
import { watchRoll } from './heel';
import { setDrillRenderer } from '../../../ui/screens/drillActor';
import { drillRenderer } from './drill';
import { setTitlePlayerArt } from '../../../art/titleTeam';
import { titlePlayer } from './titlePlayer';
import { TrialView, type Choice } from './view';

/** The opt-in developer lab owns this choice. It never enters a Flag, match seed or save. */
export function artTrial(value: Choice) {
  const picker = el('select', {
    class: 'nrl-lab-select', attrs: { 'aria-label': 'Player art' },
  });
  const options = [['game', 'Game'], ['44', 'Chibi 44 px'], ['88', 'Chibi 88 px']];
  for (const [id, label] of options) picker.append(el('option', { text: label, attrs: { value: id } }));
  picker.value = String(value);
  const choice = (): Choice => picker.value === '88' ? 88 : picker.value === '44' ? 44 : 'game';
  const cache = el('select', {
    class: 'nrl-lab-select', attrs: { 'aria-label': 'Frame preparation' },
  });
  for (const [id, label] of [['cache', 'Reuse frames'], ['warm', 'Warm strides'], ['direct', 'Draw direct']]) {
    cache.append(el('option', { text: label, attrs: { value: id } }));
  }
  const heads = el('option', { text: 'Reuse frames and heads', attrs: { value: 'heads' } });
  cache.append(heads);
  const summary = el('span');
  const controls = el('div', { class: 'nrl-lab-row nrl-lab-more' }, 'Player art', picker, cache, summary);
  const createView: MatchArt['createView'] = (scene, sheets) => {
    let view: TrialView;
    try {
      view = new TrialView(scene, sheets);
    } catch {
      summary.textContent = 'Game · art unavailable';
      picker.disabled = cache.disabled = true;
      return new LiveView(scene);
    }
    picker.disabled = false;
    const select = () => {
      cache.disabled = choice() === 'game';
      heads.disabled = choice() !== 88;
      if (heads.disabled && cache.value === 'heads') cache.value = 'cache';
      view.drawing.select(choice(), { ...DEFAULTS, direct: cache.value === 'direct',
        warm: cache.value === 'warm', reuseHeads: cache.value === 'heads' });
    };
    picker.addEventListener('change', select);
    cache.addEventListener('change', select);
    select();
    const status = () => {
      const state = view.drawing.renderReason;
      const label = state === 'trial' ? 'Trial art' : state === 'game' ? ''
        : state === 'unavailable' ? 'Game · art unavailable' : 'Game · shared scene';
      if (summary.textContent !== label) summary.textContent = label;
    };
    scene.events.on(Phaser.Scenes.Events.POST_UPDATE, status);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      picker.removeEventListener('change', select);
      cache.removeEventListener('change', select);
      scene.events.off(Phaser.Scenes.Events.POST_UPDATE, status);
    });
    return view;
  };
  return { controls, createView, onStep: watchRoll };
}

/** A scheduled game has the normal HUD and no lab controls. */
export function clubArt(size: 44 | 88): MatchArt {
  setHonoursCaptainRenderer(honoursCaptainRenderer(size));
  setKitPreviewArt(kitPreviewRenderer(size));
  setTitlePlayerArt(titlePlayer);
  setDrillRenderer(drillRenderer(size), size === 88 ? 2 : 1);
  return fixtureArt(size, true);
}

/** A standalone final has team sheets but no installed career to read. */
export function fixtureArt(size: 44 | 88, career: boolean): MatchArt {
  return {
    onStep: watchRoll,
    createView(scene, sheets) {
      try {
        const view = new TrialView(scene, sheets, career ? getState() : undefined);
        view.drawing.select(size, { ...DEFAULTS, reuseHeads: true });
        return view;
      } catch {
        console.warn('Player art unavailable. Using the game figures.');
        return new LiveView(scene);
      }
    },
  };
}
