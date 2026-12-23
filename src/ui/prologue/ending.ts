import { drawCaravan } from '../../art/caravan';
import { drawPremierTrophy } from '../../art/match/scoreboard';
import { encodeCanvas } from '../../art/portrait';
import { answerMick, acceptLicence, type Prologue } from '../../prologue/session';
import { reapersWeek } from '../../prologue/week';
import { coachLine } from '../coachVoice';
import { el } from '../dom';
import { COLOR_TOKENS as C } from '../tokens';
import { ENTRY_CSS, nightPoster, titleButton, type ProloguePage } from './entry';

const CSS = `
.gf-result .gf-copy { overflow-y:auto; justify-content:safe center; gap:clamp(8px,2.25vh,18px); }
.gf-result .gf-poster-copy { top:12%; right:32%; }
.gf-result .gf-poster-copy .gf-kicker { letter-spacing:.04em; }
.gf-result .gf-board-score { font:400 clamp(32px,10cqi,80px)/1 'Archivo Black',sans-serif; letter-spacing:-.06em; }
.gf-result .gf-board-score small { font:600 clamp(13px,4cqi,30px) Oswald,sans-serif; display:block; letter-spacing:.025em; margin-bottom:.3em; }
.gf-result .gf-cup { position:absolute; width:25%; inset:8% 6% auto auto; height:30%; object-fit:contain; filter:drop-shadow(0 6px 0 #492216a6); z-index:1; }
.gf-result .gf-poster-copy.gf-sold { right:4%; }
.gf-result .gf-van { position:absolute; width:47%; height:auto; inset:auto auto 12% 3%; filter:drop-shadow(0 6px 0 #0a0f22a6); z-index:1; }
.gf-result .gf-streamer { position:absolute; width:1%; height:2.3%; background:#ffd570; }
.gf-result .gf-streamer:nth-child(3n) { background:#ff7068; }
.gf-result .gf-streamer:nth-child(3n+1) { background:#fff2c7; }
.gf-result .gf-links { margin-bottom:auto; }
.gf-result .nrl-coach-line { align-items:flex-start; font-size:clamp(.81rem,1.72vw,1rem); }
.gf-result .nrl-coach-face { width:48px; height:52px; flex-basis:48px; }
/* Short phones and larger text scroll the words and keep the button in reach. */
@media (max-height:400px) { .gf-result .gf-copy { padding-block:8px; max-height:100dvh; } .gf-result .gf-copy > * { flex-shrink:0; }
  .gf-result .gf-cta { position:sticky; bottom:0; box-shadow:0 0 0 10px ${C.navy}; } .gf-result .gf-links { min-height:38px; } }
`;

/** Three beats: the verdict, the new owner, then Mick. A kill comes back to the
 * verdict until the call is taken; that and the licence are the saved steps.
 * Only the licence can lead to the real setup. */
export function showEnding(page:ProloguePage,run:Prologue,sold = false) {
  const {main} = page;
  const result = run.result!;
  const {won,scored,conceded} = result;
  const opponent = result.opponent ?? 'Southport';
  const poster = nightPoster();
  const board = poster.querySelector('.gf-poster-copy')!;
  if (sold && !run.answered) {
    board.classList.add('gf-sold');
    board.replaceChildren(el('div',{class:'gf-kicker',text:'Under new management'}),
      el('h2',{text:'Big Kev’s'},el('span',{text:'Discount Caravans'})));
    poster.append(el('img',{class:'gf-van',attrs:{src:encodeCanvas(drawCaravan()),alt:'A second-hand caravan on bricks'}}));
  } else {
    board.replaceChildren(
      el('div',{class:'gf-kicker',text:result.semi ? 'Semi-final   /   Full time' : 'Premier   /   Full time'}),
      el('div',{class:'gf-board-score'}, el('small',{text:'REDCLIFFE   /   '+opponent.toUpperCase()}),
        el('div',{text:scored+' – '+conceded})));
    if (won) {
      poster.append(el('img',{class:'gf-cup',attrs:{src:encodeCanvas(drawPremierTrophy()),alt:'The premiership trophy'}}));
      for (let i=0; i<36; i++) {
        const strip = el('i',{class:'gf-streamer',attrs:{'aria-hidden':'true'}});
        strip.style.cssText = 'left:'+(i*37%98)+'%;top:'+(40+i*i*23%43)+'%;transform:rotate('+(i*47%180)+'deg)';
        poster.append(strip);
      }
    }
  }
  const story = el('section',{class:'gf-copy',attrs:{'data-nrl-gf-result':won ? 'champion' : 'sacked'}});
  const error = el('p',{class:'gf-error',attrs:{role:'alert'}});
  const next = (label:string,attr:string,step:() => ReturnType<typeof answerMick>) => titleButton(label,attr,() => {
    if (!page.current()) return;
    const saved = step();
    if (!saved.ok) { error.textContent = saved.message; return; }
    if (saved.run.accepted) page.setup(saved.run);
    else showEnding(page,saved.run);
  },true);
  let action:HTMLButtonElement;
  story.append(el('div',{class:'gf-links'},titleButton('‹ Careers','data-nrl-back',page.leave)));
  if (run.answered) {
    story.append(el('div',{class:'gf-kicker',text:'Mick Dorney  /  Local League'}),
      el('h2',{text:'One working floodlight'}),
      coachLine((won ? 'Saw the cup, Coach. Saw Kev, too.' : 'Heard about the spreadsheet.')
        + ' I’ve got a paddock, nine blokes and one working floodlight. You busy?', { mood:won ? 'pleased' : 'straight' }),
      el('p',{class:'gf-pitch',text:'A town’s just got a Local League licence. No grandstand, no caravans. Name it and build it your way.'}),
      el('p',{class:'gf-small',text:run.replay ? 'Replay complete. Your club is right where you left it.'
        : 'Free to start. Pay only to play on into Week 1.'}));
    action = run.replay ? titleButton('Back to careers ▸','data-nrl-gf-licence',() => { if (page.current()) page.leave(); },true)
      : next('Take the licence ▸','data-nrl-gf-licence',() => acceptLicence(run));
  } else if (sold) {
    story.append(el('div',{class:'gf-kicker',text:'Club statement  /  New coach'}),
      el('h2',{text:'Kev gets the job'}),
      el('p',{class:'gf-pitch',text:'Big Kev’s Discount Caravans has bought the Reapers. Kev looked hard at every candidate for coach and went with Kev.'}),
      el('p',{class:'gf-pitch',text:won
        ? 'The board shakes your hand, thanks you for the premiership and asks for the car-park remote.'
        : 'Then Kev turns the laptop around and shows the board his tipping spreadsheet. He’s tipped against you since March.'}),
      el('div',{class:'gf-kicker',text:'Incoming call  /  Mick Dorney'}));
    action = next('Answer Mick ▸','data-nrl-gf-answer',() => answerMick(run));
  } else {
    story.append(
      el('div',{class:'gf-kicker',text:won ? 'Board objective met  /  Premiers' : 'Board objective failed  /  '+(result.semi ? 'Knocked out' : 'Runners-up')}),
      el('h2',{text:won ? 'Redcliffe reign!' : result.semi ? 'Season over' : 'So close it hurts'}),
    );
    if (scored === conceded) story.append(el('p',{class:'gf-small',text:'Still level after golden point. ' + (won ? 'Redcliffe' : opponent) + ' take it as the higher seed.'}));
    if (result.centreTries) {
      const w = reapersWeek(run);
      story.append(el('p',{class:'gf-small',text:w.centre.name + (w.centre === w.junior ? ' scores on debut' : ' gets over the line') + ' in a Grand Final.'}));
    }
    story.append(el('p',{class:'gf-pitch',text:won
      ? 'The hill’s still singing your name. Someone’s put the cup in the front seat and done its belt up. The board would like a quick word.'
      : 'The sheds are quiet. Nobody’s touched the party pies. The board would like a quick word, and there’s a caravan parked in your spot.'}));
    action = titleButton('See the board ▸','data-nrl-gf-board',() => { if (page.current()) showEnding(page,run,true); },true);
  }
  story.append(error,action);
  main.className = 'nrl-title-main gf-entry gf-result';
  main.replaceChildren(el('style',{text:ENTRY_CSS+CSS}),poster,story);
}
