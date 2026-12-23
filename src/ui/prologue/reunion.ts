import type { Reunion } from '../../prologue/reunion';
import { coachLine } from '../coachVoice';
import { setBackLayer } from '../back';
import { button, closeModal, el, openModal } from '../dom';

/** The normal match sheet and clock start after this one pre-kick-off beat. */
export function introduceReunion(story: Reunion, play: () => void, release: () => void): void {
  const start = button('Take the field ▸', () => { closeModal(); play(); }, { class: 'nrl-btn-primary' });
  start.setAttribute('data-nrl-reunion-play', '');
  const content = el('section', {
    class: 'gf-reunion', attrs: { 'data-nrl-reunion': '', role: 'dialog', 'aria-modal': 'true', 'aria-label': story.fixture },
  }, el('style', { text: `
    .gf-reunion { position: fixed; inset: 0; z-index: 110; display: grid; place-items: center; pointer-events: auto;
      background: #05101acc; padding: max(16px, env(safe-area-inset-top)) max(20px, env(safe-area-inset-right)) max(16px, env(safe-area-inset-bottom)) max(20px, env(safe-area-inset-left)); }
    .gf-reunion article { box-sizing: border-box; padding: 16px; width: min(100%, 520px); display: grid; gap: 12px; overflow: auto; max-height: 100%;
      background: var(--nrl-sheet); color: var(--nrl-text); border-radius: 16px; border: 1px solid var(--nrl-line-2); }
    .gf-reunion h2 { margin: 0; font: 700 1.45rem/1.15 var(--nrl-f-label); text-transform: uppercase; overflow-wrap: anywhere; }
    .gf-reunion small { font: 700 .875rem var(--nrl-f-label); letter-spacing: .08em; color: var(--nrl-accent); text-transform: uppercase; }
    .gf-reunion button { min-height: 44px; }
  ` }), el('article', {}, el('small', { text: story.contest + '   /   The reunion' }),
    el('h2', { text: story.fixture }), coachLine(story.line, { mood: story.champion ? 'pleased' : 'straight' }), start));
  openModal(content, { fullScreen: true, onRemove: release });
  // Back must not dismiss the reunion: the held week only starts from its button.
  setBackLayer(content, () => {});
  start.focus();
}
