// A title page, before any career is opened or autosave is enabled.
import { BRAND } from '../../brand';
import { encodeCanvas } from '../../art/portrait';
import { FINALS_DAYS, finishFinal, readPrologue, retryFinals, startPrologue, type GrandFinalResult, type Prologue } from '../../prologue/session';
import { readFinals } from '../../prologue/finalsTrial';
import { NAME_MAX } from '../../data/names';
import { el } from '../dom';
import { fillWordmark } from '../wordmark';
import { openLoginDialog, openPaywall } from '../screens/paywall';
import { COLOR_TOKENS as C } from '../tokens';

export const ENTRY_CSS = `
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
  /** Into the finals club. `refused` says why it stayed on the title. */
  open: (run: Prologue, refused: (message: string) => void) => void;
}

/** An attempt played to its end whose result the checkpoint does not have yet. */
export function finalsJustEnded(): boolean {
  const saved = readPrologue();
  return saved.ok && saved.run?.version === 2 && !saved.run.result && readFinals(saved.run).at === 'over';
}

export function showPrologueEntry(page: ProloguePage, previous: Prologue | null, replay: boolean): void {
  const { main, leave } = page;
  const resume = previous && !replay ? previous : null;
  const stage = resume?.version === 2 && !resume.result ? readFinals(resume) : null;
  if (stage?.at === 'over') return showFullTime(page, resume!, stage.result);
  main.className = 'nrl-title-main gf-entry';
  const copy = el('section', {class:'gf-copy', attrs:{'data-nrl-prologue':''}});
  main.replaceChildren(el('style',{text:ENTRY_CSS}), nightPoster(), copy);
  const error = el('p', {class:'gf-error', attrs:{role:'alert'}});
  const links = el('div', {class:'gf-links'},
    titleButton('‹ Careers', 'data-nrl-back', leave),
    titleButton('Full game', 'data-nrl-full-game', () => openPaywall({reason:'title'})),
    titleButton('Log in', 'data-nrl-login', () => openLoginDialog()));
  const name = el('input', {class:'nrl-title-input',attrs:{
    type:'text', maxlength:String(NAME_MAX), placeholder:'Coach', 'data-nrl-prologue-name':'',
    autocapitalize:'words', autocomplete:'off', enterkeyhint:'go',
  }});
  name.value = previous?.coachName ?? '';
  let run = resume; // Kept once started: a club that would not open is tried again, not started again.
  const play = () => {
    if (!page.current()) return;
    const saved = run ? {ok:true as const, run} : startPrologue(previous, name.value, replay);
    if (!saved.ok) { error.textContent = saved.message; return; }
    run = saved.run;
    showRun(page, saved.run);
  };
  const damaged = stage?.at === 'unreadable', newer = stage?.at === 'newer' ? stage : null;
  const when = newer ? 'Update needed' : resume?.accepted ? 'Start your club' : resume?.result ? 'Full time'
    : stage ? stage.at === 'final' ? 'Grand Final' : 'Semi-final'
    : FINALS_DAYS[resume?.choices.length ?? 0] ?? 'Grand Final';
  copy.append(
    el('div', {class:'gf-kicker', text: resume ? 'Saved game  /  ' + when : 'Free finals trial  /  Two club weeks'}),
    el('h2',{text:damaged ? 'Dog ate the team sheet' : resume ? 'Back in the sheds' : 'Win it or walk.'}),
    el('p',{class:'gf-pitch',text: damaged
      ? 'Your Reapers save is damaged and can’t be opened. You’ll have to start again from the semi.'
      : resume
      ? `Welcome back, ${resume.coachName || 'Coach'}. Your spot with the Reapers is saved.`
      : 'You run the Redcliffe Reapers. Win the semi and the Grand Final’s yours to play for.'}),
    el('p',{class:'gf-small',text:replay || resume?.replay
      ? 'Replay for free. Your saved club stays as you left it.'
      : 'Both matches are free, with no account. Pay once to keep the club you start after.'}),
  );
  if (damaged) copy.setAttribute('data-nrl-finals-damaged', '');
  if (newer) error.textContent = newer.message;
  if (!resume) copy.append(el('label',{text:'Your name (optional)'}, name));
  const cta = titleButton(damaged ? 'Start again ▸' : resume ? 'Continue ▸' : replay ? 'Replay the finals ▸' : 'Play the semi ▸', 'data-nrl-prologue-start', play, true);
  name.addEventListener('keydown', ev => { if (ev.key === 'Enter' && !ev.isComposing) play(); });
  // Nothing here can open a newer save, and starting over would lose it.
  copy.append(error, ...(newer ? [] : [cta]), links);
}

function showRun(page: ProloguePage, run: Prologue): void {
  if (run.accepted) return page.setup(run);
  const error = page.main.querySelector('.gf-error')!;
  if (run.version === 2 && !run.result) {
    const { at } = readFinals(run);
    const told = !!page.main.querySelector('[data-nrl-finals-damaged]');
    // It changed since the page was drawn: say so before anything is replaced.
    if (at === 'newer' || (at === 'unreadable' && !told)) return showPrologueEntry(page, run, false);
    if (at !== 'unreadable') return page.open(run, message => { error.textContent = message; });
    // Nothing in it can be played or trusted. The checkpoint is sound, so start this one over.
    const again = retryFinals(run);
    if (!again.ok) { error.textContent = again.message; return; }
    return page.open(again.run, message => { error.textContent = message; });
  }
  const screen = run.result ? import('./ending').then(m => m.showEnding) : import('./week').then(m => m.showWeek);
  void screen.then(show => {
    if (page.current() && page.main.querySelector('.gf-error') === error) show(page, run);
  }).catch(() => {
    error.textContent = 'Couldn’t load the club. Return to Careers and try again.';
  });
}

/** The attempt is over. A final goes straight to the board. A lost semi stands until the coach
 * has another crack at it or takes the call. */
function showFullTime(page: ProloguePage, run: Prologue, result: GrandFinalResult): void {
  const { main } = page;
  const error = el('p', {class:'gf-error', attrs:{role:'alert'}});
  const verdict = () => {
    if (!page.current()) return;
    const saved = finishFinal(next ?? run, result);
    if (!saved.ok) { error.textContent = saved.message; return; }
    showRun(page, saved.run);
  };
  let next: Prologue | undefined;
  const again = () => {
    if (!page.current()) return;
    const saved = next ? {ok:true as const, run:next} : retryFinals(run);
    if (!saved.ok) { error.textContent = saved.message; return; }
    next = saved.run;
    page.open(saved.run, message => { error.textContent = message; });
  };
  const copy = el('section', {class:'gf-copy', attrs:{'data-nrl-finals-over': result.semi ? 'semi' : result.won ? 'champion' : 'final'}});
  main.className = 'nrl-title-main gf-entry';
  main.replaceChildren(el('style',{text:ENTRY_CSS}), nightPoster(), copy);
  const score = `Redcliffe ${result.scored}–${result.conceded} ${result.opponent}`;
  const links = el('div', {class:'gf-links'}, titleButton('‹ Careers', 'data-nrl-back', page.leave));
  if (!result.semi) {
    copy.append(el('div', {class:'gf-kicker', text:'Grand Final  /  Full time'}), el('h2', {text:score}),
      el('p', {class:'gf-pitch', text:'The board would like a word.'}), error,
      titleButton('See the board ▸', 'data-nrl-finals-verdict', verdict, true), links);
    verdict();
    return;
  }
  links.append(titleButton(run.replay ? 'Finish here' : 'Leave it there', 'data-nrl-finals-verdict', verdict));
  copy.append(el('div', {class:'gf-kicker', text:'Semi-final  /  Knocked out'}), el('h2', {text:score}),
    el('p', {class:'gf-pitch', text:'Season over. The result stands, and so does the bloke at the servo who saw it coming.'}),
    el('p', {class:'gf-small', text:'Play the semi again for free with the same club and a fresh match. Your careers aren’t touched.'}),
    error, titleButton('Replay the semi ▸', 'data-nrl-finals-again', again, true), links);
}
