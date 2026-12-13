// A title page, before any career is opened or autosave is enabled.
import { BRAND } from '../../brand';
import { encodeCanvas } from '../../art/portrait';
import { cardById } from '../../data/events';
import { chooseDay, FINALS_DAYS, startPrologue, type Prologue } from '../../prologue/session';
import { NAME_MAX } from '../../data/names';
import { el } from '../dom';
import { fillWordmark } from '../wordmark';
import { openLoginDialog, openPaywall } from '../screens/paywall';
import { COLOR_TOKENS as C } from '../tokens';

const ENTRY_CSS = `
.nrl-title:has(.gf-entry) { padding: 0; }
.nrl-title-main.gf-entry { flex: none; display: grid; grid-template-columns: 1fr 1fr; gap: 0; max-width: 1100px;
  background: ${C.navy}; overflow: hidden; }
.gf-poster { position: relative; isolation: isolate; overflow: hidden; background: ${C.panel}; container-type: inline-size; }
.gf-poster img { width: 100%; height: 100%; position: absolute; inset: 0; object-fit: cover;
  image-rendering: pixelated; z-index: -1; }
.gf-entry .gf-logo { font-size: clamp(13px, 4.6cqi, 24px); text-align: left; letter-spacing: -.05em; margin-bottom: .85em; }
.gf-poster-copy { position: absolute; top: 7%; left: max(6%, var(--nrl-safe-l, env(safe-area-inset-left, 0px))); right: 4%; }
.gf-poster h2 { margin: 0; text-transform: uppercase; font: 400 10.25cqi/.92 'Archivo Black', sans-serif;
  letter-spacing: -.067em; text-shadow: 0 .08em 0 ${C.ink}; }
.gf-poster h2 span { display: block; color: ${C.accent}; }
.gf-copy { min-width: 0; min-height: min(94dvh, 520px); display: flex; flex-direction: column; justify-content: center;
  padding: max(14px, var(--nrl-safe-t, 0px)) max(5%, var(--nrl-safe-r, env(safe-area-inset-right, 0px))) max(20px, var(--nrl-safe-b, 0px)) 6%;
  gap: clamp(10px, 3vh, 24px); }
.gf-kicker { font: 700 clamp(.625rem, 1.35vw, .8rem)/1.35 'JetBrains Mono', monospace;
  color: ${C.accent}; text-transform: uppercase; letter-spacing: .09em; }
.gf-copy h2 { margin: 0; font: 700 clamp(1.45rem, 4.8vw, 3rem)/1.05 Oswald, sans-serif;
  text-transform: uppercase; letter-spacing: -.025em; }
.gf-copy p { margin: 0; line-height: 1.45; color: ${C.text2}; overflow-wrap: anywhere; }
.gf-copy .gf-pitch { font-size: clamp(.82rem, 1.75vw, 1rem); }
.gf-copy .gf-small { font-size: clamp(.715rem, 1.45vw, .875rem); }
.gf-copy .gf-error { color: ${C.neg}; }
.gf-error:empty { display: none; }
.gf-copy label { display: grid; gap: 5px; color: ${C.text2}; font-weight: 500; font-size: .8rem; }
.gf-copy .nrl-title-input { width: 100%; min-height: 44px; }
.gf-cta { width: 100%; white-space: normal; }
.gf-links { display:flex; gap: 8px; justify-content: space-between; flex-wrap: wrap; }
.gf-links .nrl-title-btn { font-size: .78rem; padding: 0 4px; }
.gf-entry + .nrl-title-build { display: none; }
@media (max-height: 440px) {
  .gf-copy { gap: 8px; padding-top: 10px; padding-bottom: max(8px,env(safe-area-inset-bottom)); }
  .gf-copy .gf-pitch { font-size: .8rem; }
  .gf-copy p { line-height: 1.25; }
  .gf-copy .gf-small { font-size: .72rem; }
  .gf-copy label { gap: 2px; font-size: .72rem; }
  .gf-links .nrl-title-btn { font-size: .72rem; }
}
@media (max-height: 358px) {
  .gf-copy { gap: 5px; padding-block: 5px; }
  .gf-copy h2 { font-size: 1.6rem; }
  .gf-entry .gf-logo { margin-bottom: .55em; }
  .gf-poster h2 { font-size: min(10.25cqi,12vh); }
}
@media (max-aspect-ratio: 5/4) {
  .nrl-title-main.gf-entry { grid-template-columns: 1fr; max-width: 520px; }
  .gf-poster { aspect-ratio: 1.5; }
  .gf-copy { min-height: auto; }
}
`;

let artwork: string | undefined;
export function nightPoster(): HTMLElement {
  const picture = el('div', {class: 'gf-poster'});
  const img = el('img', {attrs: {alt: ''}});
  if (artwork) img.src = artwork;
  else void import('../../art/finalNight').then(({ finalNight }) => {
    artwork ??= encodeCanvas(finalNight());
    if (artwork) img.src = artwork;
  }).catch(() => { /* The title and all choices work offline without the poster. */ });
  const logo = fillWordmark(el('h1', {class: 'gf-logo'}), BRAND);
  picture.append(img, el('div', {class:'gf-poster-copy'}, logo, el('h2', {text:'Grand Final'}, el('span',{text:'Week'}))));
  return picture;
}

export function titleButton(label: string, attr: string, onClick: () => void, primary = false): HTMLButtonElement {
  return el('button', {
    class: 'nrl-title-btn ' + (primary ? 'nrl-title-btn-go gf-cta' : 'nrl-title-btn-text'),
    text: label, attrs: {type: 'button', [attr]: ''}, onClick,
  });
}

export interface ProloguePage {
  main: HTMLElement;
  leave: () => void;
  current: () => boolean;
  setup: (run: Prologue) => void;
}

export function showPrologueEntry(page: ProloguePage, previous: Prologue | null, replay: boolean): void {
  const { main, leave } = page;
  main.className = 'nrl-title-main gf-entry';
  const copy = el('section', {class:'gf-copy', attrs:{'data-nrl-prologue':''}});
  main.replaceChildren(el('style',{text:ENTRY_CSS}), nightPoster(), copy);
  const error = el('p', {class:'gf-error', attrs:{role:'alert'}});
  const links = el('div', {class:'gf-links'},
    titleButton('‹ Careers', 'data-nrl-back', leave),
    titleButton('Full game', 'data-nrl-full-game', () => openPaywall({reason:'title'})),
    titleButton('Log in', 'data-nrl-login', () => openLoginDialog()));
  const resume = previous && !replay ? previous : null;
  const name = el('input', {class:'nrl-title-input',attrs:{
    type:'text', maxlength:String(NAME_MAX), placeholder:'Coach', 'data-nrl-prologue-name':'',
    autocapitalize:'words', autocomplete:'off', enterkeyhint:'go',
  }});
  name.value = previous?.coachName ?? '';
  const play = () => {
    if (!page.current()) return;
    const saved = resume ? {ok:true as const, run:resume} : startPrologue(previous, name.value, replay);
    if (!saved.ok) { error.textContent = saved.message; return; }
    showRun(page, saved.run);
  };
  const when = resume?.accepted ? 'Start your club' : resume?.result ? 'Full time'
    : FINALS_DAYS[resume?.choices.length ?? 0] ?? 'Grand Final';
  copy.append(
    el('div', {class:'gf-kicker', text: resume ? 'Saved game  /  ' + when : 'Free prologue  /  8–12 min'}),
    el('h2',{text:resume ? 'Back in the sheds' : 'Win it or walk.'}),
    el('p',{class:'gf-pitch',text: resume
      ? `Welcome back, ${resume.coachName || 'Coach'}. Your spot with the Reapers is saved.`
      : 'You’ve taken the Redcliffe Reapers to the Grand Final. The board wants a premiership. Your job’s on the line.'}),
  );
  if (!resume) copy.append(el('label',{text:'Your name (optional)'}, name));
  const cta = titleButton(resume ? 'Continue ▸' : replay ? 'Replay prologue ▸' : 'Start Grand Final Week ▸', 'data-nrl-prologue-start', play, true);
  name.addEventListener('keydown', ev => { if (ev.key === 'Enter' && !ev.isComposing) play(); });
  copy.append(error, cta, el('p',{class:'gf-small',text:replay || resume?.replay
    ? 'Replay for free. Your saved club stays as you left it.'
    : 'Play the final and set up your own club for free. One purchase unlocks the rest of your career.'}), links);
}

function showRun(page: ProloguePage, run: Prologue): void {
  if (run.accepted) return page.setup(run);
  const panel = page.main.querySelector('.gf-copy')!;
  const radio = cardById('pressSpray')!;
  const decision = run.choices[0];
  const error = el('p', {class:'gf-error', attrs:{role:'alert'}});
  panel.replaceChildren(
    el('div', {class:'gf-kicker',text:'Redcliffe Reapers  /  Monday'}),
    el('h2', {text:radio.title}),
    el('p', {text:decision === undefined ? radio.text : radio.choices[decision]!.outcome}),
  );
  if (decision === undefined) {
    for (const i of [0, 1] as const) panel.append(titleButton(radio.choices[i]!.label, 'data-nrl-radio-' + i, () => {
      if (!page.current()) return;
      const next = chooseDay(run, i);
      if (next.ok) showRun(page, next.run);
      else error.textContent = next.message;
    }, true));
  } else panel.append(el('p', {text:'Monday saved. You can return to this point from Careers.'}));
  panel.append(error, titleButton('‹ Careers', 'data-nrl-back', page.leave));
}
