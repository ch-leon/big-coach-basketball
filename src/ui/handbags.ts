import { AudioEngine } from '../fx/audio';
import { scufflePicture } from '../art/match/handbags';
import type { Side } from '../match/core/snapshot';
import { Handbags, WHISTLE_MS, type Scuffle, type ScuffleWinner } from '../match/league/scuffle';
import type { TeamSheet } from '../sim/events';
import { el } from './dom';
import { COLOR_TOKENS as C } from './tokens';

const RULES = `
.hb-ring { color:${C.text}; background:radial-gradient(ellipse,#0b1220db,#05070df5); position:fixed; inset:0;
  max-width:none; max-height:none; width:100%; height:100%; box-sizing:border-box; margin:0; border:0;
  padding:max(6px,env(safe-area-inset-top)) max(12px,env(safe-area-inset-right)) max(7px,env(safe-area-inset-bottom)) max(12px,env(safe-area-inset-left));
  font:500 .9rem/1.2 Inter,sans-serif; user-select:none; -webkit-user-select:none; touch-action:none; }
.hb-ring[open] { display:grid; grid-template-rows:auto auto minmax(72px,1fr) auto auto; justify-items:center; align-items:center;
  gap:clamp(4px,1.5vh,12px); }
.hb-ring::backdrop { background:#05070d55; }
.hb-top,.hb-buttons,.hb-scores { display:flex; width:min(100%,820px); align-items:center; gap:12px; justify-content:space-between; }
.hb-ring button { border:0; font:700 1rem/1.05 Oswald,sans-serif; text-transform:uppercase; background:${C.raised};
  color:white; border-radius:10px; padding:8px 12px; min-height:44px; min-width:44px; touch-action:none; cursor:pointer; }
.hb-ring button:focus-visible { outline:3px solid white; outline-offset:2px; }
.hb-ring button:active,.hb-ring [aria-pressed=true] { box-shadow:inset 0 0 0 3px white; }
.hb-ring [data-hb-skip] { background:none; font-size:.83rem; color:${C.text2}; }
.hb-top h2 { transform:skew(-8deg); margin:0; color:#ffe052; text-shadow:0 .08em 0 #b92f25, 0 .14em 0 #60181f;
  letter-spacing:-.055em; font:400 clamp(1.35rem,6vh,3.5rem)/1 'Archivo Black',sans-serif; }
.hb-top strong { font:700 1.1rem 'JetBrains Mono',monospace; width:70px; }
.hb-scores { font:600 clamp(.8rem,2vw,1.25rem)/1.2 Oswald,sans-serif; }
.hb-scores b { background:${C.raised}; text-align:center; font-variant-numeric:tabular-nums; padding:3px 12px; border-radius:6px; }
.hb-scores span { flex:1; }
.hb-scores span:first-child { text-align:right; color:#ffb243; }
.hb-ring canvas { image-rendering:pixelated; width:auto; height:100%; max-height:310px; max-width:100%; object-fit:contain; border-radius:12px; }
.hb-hint { text-align:center; font-size:clamp(.77rem,1.8vw,1rem); line-height:1.3; max-width:780px; }
.hb-hint[data-warn] { color:#ffe052; font-weight:bold; }
.hb-buttons { justify-content:center; }
.hb-buttons button { min-height:clamp(50px,15vh,90px); width:28%; font-size:clamp(.95rem,3vw,1.5rem); }
.hb-buttons button:last-child { background:${C.accent}; color:${C.onAccent}; }
.hb-buttons [data-hb-move] { margin-right:auto; background:linear-gradient(90deg,#182b44,#345474,#182b44); }
.hb-buttons [data-hb-swing]:disabled { opacity:.55; }
.hb-buttons button:only-child { width:min(100%,340px); }
@media(max-height:360px) { .hb-ring[open] { gap:4px; } .hb-ring { font-size:.8rem; } }
`;

interface ScuffleOptions {
  home: TeamSheet;
  away: TeamSheet;
  side: Side;
  prompt: Scuffle;
  save: (winner: ScuffleWinner) => boolean;
  resume: () => void;
  whistle?: () => void;
}

export interface HandbagsHandle { close: () => void }

export function showHandbags(opts: ScuffleOptions): HandbagsHandle {
  const {prompt,side} = opts;
  const rival = side === 'home' ? 'away' : 'home';
  const game = new Handbags();
  const ring = el('dialog', {class:'hb-ring',attrs:{'aria-label':'Handbags, match paused','data-nrl-handbags':''}});
  const timer = el('strong',{text:'6.0s'});
  const score = el('b',{text:'0 – 0'});
  const canvas = el('canvas',{attrs:{'aria-hidden':'true'}});
  const paint = scufflePicture(canvas,prompt,side,opts.home,opts.away);
  const hint = el('div',{class:'hb-hint',text:'Drag to move. Swing in close. Hold Brace when he winds up. First to two wins.'});
  const buttons = el('div',{class:'hb-buttons'});
  function button(action: string, text: string, onClick?: () => void) {
    return el('button',{text,attrs:{type:'button',['data-hb-'+action]:''},...(onClick ? {onClick} : {})});
  }
  // A lab has no career, settings store or match audio subscriptions. Make the
  // one-shot sound inside a gesture and dispose of it when leaving the card.
  let localAudio: AudioEngine | undefined;
  function unlock() {
    if (opts.whistle || localAudio) return;
    try {
      localAudio = new AudioEngine(undefined, { muted:false, volume:.45 });
      void localAudio.resume();
    } catch { /* The whistle must still settle in browsers without WebAudio. */ }
  }
  const skip = button('skip', 'Skip', () => { unlock(); finish(prompt.automatic); });
  const move = button('move','◂ Drag ▸');
  const brace = button('brace','Brace');
  const swing = button('swing','Swing',() => game.swing());
  const start = button('start','Square up ▸',begin);
  const bar = el('div',{class:'hb-top'},timer,el('h2',{text:'HANDBAGS!'}),skip);
  const scores = el('div',{class:'hb-scores'},el('span',{text:'You · '+prompt[side].name}),score,el('span',{text:prompt[rival].name}));
  buttons.append(start);
  ring.append(el('style',{text:RULES}),bar,scores,canvas,hint,buttons);
  document.body.append(ring);
  const previous = document.activeElement;
  let frame = 0, last = 0;
  let started = false, done = false, closed = false;
  function close() {
    if (closed) return;
    closed = true;
    localAudio?.dispose();
    cancelAnimationFrame(frame);
    ring.close();
    ring.remove();
    if (previous instanceof HTMLElement && previous.isConnected) previous.focus({preventScroll:true});
  }
  function finish(winner: ScuffleWinner) {
    if (closed || done) return;
    done = true;
    cancelAnimationFrame(frame);
    skip.disabled = true;
    skip.style.visibility = 'hidden';
    if (opts.whistle) opts.whistle();
    else localAudio?.playSfx('whistle');
    hint.removeAttribute('data-warn');
    timer.textContent = 'TIME';
    const back = button('continue','Back to footy ▸', () => {
      if (closed) return;
      close();
      opts.resume();
    });
    const save = () => {
      if (!opts.save(winner)) {
        hint.textContent = 'Couldn’t save the whistle. Check your storage, then try again.';
        buttons.replaceChildren(button('retry', 'Retry save', save));
        return;
      }
      const won = winner === 'draw' ? 'A draw. No lift.' : prompt[winner].name + ' wins it. A lift for ' + opts[winner].name + '.';
      const penalty = prompt.offender === 'home' ? opts.away.name : opts.home.name;
      hint.textContent = won + ' Both in the bin. Penalty to ' + penalty + '.';
      buttons.replaceChildren(back);
      back.focus();
    };
    save();
  }
  function tick(now:number) {
    if (closed || done) return;
    if (!document.hidden && last) game.advance(Math.min(100,now-last));
    last = now;
    const remaining = WHISTLE_MS - game.elapsed;
    timer.textContent = (remaining/1000).toFixed(1)+'s';
    score.textContent = game.mine+' – '+game.theirs;
    swing.disabled = !game.ready;
    brace.setAttribute('aria-pressed',String(game.braced));
    hint.toggleAttribute('data-warn',game.windingUp);
    hint.textContent = game.elapsed-game.impactAt < 330 ? game.impact
      : game.windingUp ? 'Wind-up! Brace or pull back.'
      : game.braced ? 'Braced. Release to swing.' : 'Drag forward to close the gap. Swing when he’s open.';
    paint(game);
    if (game.over) finish(game.result === 'draw' ? 'draw' : game.result === 'me' ? side : rival);
    else frame = requestAnimationFrame(tick);
  }
  function begin() {
    if (started || done) return;
    started = true;
    unlock();
    buttons.replaceChildren(move,brace,swing);
    frame = requestAnimationFrame(tick);
  }
  const drag = (ev: PointerEvent) => {
    const box = move.getBoundingClientRect();
    game.move(2*(ev.clientX-box.left)/box.width-1);
  };
  move.onpointerdown = e => { move.setPointerCapture(e.pointerId); drag(e); };
  move.onpointermove = e => { if (move.hasPointerCapture(e.pointerId)) drag(e); };
  move.onlostpointercapture = () => game.move(0);
  brace.onpointerdown = e => { brace.setPointerCapture(e.pointerId); game.brace(true); };
  brace.onlostpointercapture = () => game.brace(false);
  ring.onkeydown = e => {
    if (!started || done) return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') game.move(e.key === 'ArrowLeft' ? -1 : 1);
    else if (e.key.toLowerCase() === 'b') game.brace(true);
    else if (e.code === 'Space') game.swing();
    else return;
    e.preventDefault();
  };
  ring.onkeyup = e => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') game.move(0);
    if (e.key.toLowerCase() === 'b') game.brace(false);
  };
  ring.oncancel = e => { e.preventDefault(); };
  ring.showModal();
  start.focus();
  paint(game);
  return {close};
}
