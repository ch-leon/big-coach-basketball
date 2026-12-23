import { drawPremierTrophy } from '../../art/match/scoreboard';
import { encodeCanvas } from '../../art/portrait';
import { answerMick, acceptLicence, type Prologue } from '../../prologue/session';
import { reapersWeek } from '../../prologue/week';
import { coachLine } from '../coachVoice';
import { el } from '../dom';
import { ENTRY_CSS, nightPoster, titleButton, type ProloguePage } from './entry';

const CSS = `
.gf-result .gf-copy { overflow-y:auto; justify-content:safe center; gap:clamp(8px,2.25vh,18px); }
.gf-result .gf-poster-copy { top:12%; right:32%; }
.gf-result .gf-poster-copy .gf-kicker { letter-spacing:.04em; }
.gf-result .gf-board-score { font:400 clamp(32px,10cqi,80px)/1 'Archivo Black',sans-serif; letter-spacing:-.06em; }
.gf-result .gf-board-score small { font:600 clamp(13px,4cqi,30px) Oswald,sans-serif; display:block; letter-spacing:.025em; margin-bottom:.3em; }
.gf-result .gf-cup { position:absolute; width:25%; inset:8% 6% auto auto; height:30%; object-fit:contain; filter:drop-shadow(0 6px 0 #492216a6); z-index:1; }
.gf-result .gf-streamer { position:absolute; width:1%; height:2.3%; background:#ffd570; }
.gf-result .gf-streamer:nth-child(3n) { background:#ff7068; }
.gf-result .gf-streamer:nth-child(3n+1) { background:#fff2c7; }
.gf-result .gf-links { margin-bottom:auto; }
.gf-result .nrl-coach-line { align-items:flex-start; font-size:clamp(.81rem,1.72vw,1rem); }
.gf-result .nrl-coach-face { width:48px; height:52px; flex-basis:48px; }
@media (max-height:400px) { .gf-result .gf-copy { padding-block:8px; } .gf-result .gf-links { min-height:38px; } }
`;

/** The scoreboard and board verdict survive a kill. Taking the call is a
 * second, saved step. Only the licence can lead to the real setup. */
export function showEnding(page:ProloguePage,run:Prologue) {
  const {main} = page;
  const result = run.result!;
  const {won,scored,conceded} = result;
  const poster = nightPoster();
  const score = el('div',{class:'gf-board-score'}, el('small',{text:'REDCLIFFE   /   '+(result.opponent ?? 'Southport').toUpperCase()}),
    el('div',{text:scored+' – '+conceded}));
  poster.querySelector('.gf-poster-copy')!.replaceChildren(
    el('div',{class:'gf-kicker',text:result.semi ? 'Semi-final   /   Full time' : 'Premier   /   Full time'}),score);
  if (won) {
    poster.append(el('img',{class:'gf-cup',attrs:{src:encodeCanvas(drawPremierTrophy()),alt:'The premiership trophy'}}));
    for (let i=0; i<36; i++) {
      const strip = el('i',{class:'gf-streamer',attrs:{'aria-hidden':'true'}});
      strip.style.cssText = 'left:'+(i*37%98)+'%;top:'+(40+i*i*23%43)+'%;transform:rotate('+(i*47%180)+'deg)';
      poster.append(strip);
    }
  }
  const story = el('section',{class:'gf-copy',attrs:{'data-nrl-gf-result':won ? 'champion' : 'sacked'}});
  const error = el('p',{class:'gf-error',attrs:{role:'alert'}});
  const action = titleButton(run.answered ? run.replay ? 'Back to careers ▸' : 'Take the licence ▸' : 'Answer Mick ▸',
    run.answered ? 'data-nrl-gf-licence' : 'data-nrl-gf-answer',() => {
      if (!page.current()) return;
      if (run.answered && run.replay) { page.leave(); return; }
      const next = run.answered ? acceptLicence(run) : answerMick(run);
      if (!next.ok) { error.textContent = next.message; return; }
      if (next.run.accepted) page.setup(next.run);
      else showEnding(page,next.run);
    },true);
  story.append(el('div',{class:'gf-links'},titleButton('‹ Careers','data-nrl-back',page.leave)));
  if (!run.answered) {
    story.append(
      el('div',{class:'gf-kicker',text:won ? 'Board objective met  /  Premiers' : 'Board objective failed  /  Sacked'}),
      el('h2',{text:won ? 'Redcliffe reign!' : 'Reapers axe coach'}),
    );
    if (scored === conceded) story.append(el('p',{class:'gf-small',text:'Still level after golden point. ' + (won ? 'Redcliffe' : result.opponent ?? 'Southport') + ' take it as the higher seed.'}));
    if (result.centreTries) {
      const w = reapersWeek(run);
      story.append(el('p',{class:'gf-small',text:w.centre.name + (w.centre === w.junior ? ' scores on debut' : ' gets over the line') + ' in a Grand Final.'}));
    }
    story.append(el('p',{class:'gf-pitch',text:won
      ? 'The hill’s still singing your name. The board wants you back next year. You’ve got a premiership. Now you get to choose.'
      : '“We’re going in a different direction.” The chairman’s on breakfast radio before you’ve even cleared your desk.'}),
      el('div',{class:'gf-kicker',text:'Incoming call  /  Mick Dorney'}));
  } else {
    story.append(el('div',{class:'gf-kicker',text:'Mick Dorney  /  Local League'}),
      el('h2',{text:won ? 'Go out on top?' : 'One more crack?'}),
      coachLine(won ? 'Premiership coach, eh? Reckon you could do it from scratch?' : 'Heard the news, Coach. How’d you like to give that board a reason to regret it?', { mood:won ? 'pleased' : 'straight' }),
      el('p',{class:'gf-pitch',text:'A town’s just got a Local League licence. Bit of land, a handful of players and barely enough money to paint the lines. I reckon we could build something special together.'}));
    if (run.replay) story.append(el('p',{class:'gf-small',text:'Replay complete. Your club is right where you left it.'}));
  }
  story.append(error,action);
  main.className = 'nrl-title-main gf-entry gf-result';
  main.replaceChildren(el('style',{text:ENTRY_CSS+CSS}),poster,story);
}
