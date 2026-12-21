import { coachLine } from '../coachVoice';
import { el } from '../dom';
import { showLandscapeDialog } from '../orientation';
import { COLOR_TOKENS as C } from '../tokens';

const RULES = `
.gf-stop {
  color:${C.text}; background:linear-gradient(152deg,#263950,#121e33 72%);
  box-sizing:border-box; width:min(580px,89vw); max-height:calc(100dvh - 20px);
  border:1px solid #62758d; border-top:4px solid ${C.accent}; border-radius:15px;
  padding:clamp(14px,4vh,26px) clamp(18px,3vw,32px); overflow:auto;
  box-shadow:0 15px 48px #0308138a; font:500 clamp(.81rem,1.78vw,1rem)/1.4 Inter,sans-serif;
}
.gf-stop::backdrop { background:linear-gradient(#030c1d74,#050913ad); }
.gf-stop .gf-clock { color:#ffc26d; font:700 clamp(.7rem,1.45vw,.88rem)/1.3 'JetBrains Mono',monospace; text-transform:uppercase; }
.gf-stop h2 { font:700 clamp(1.55rem,4.9vh,2.6rem)/1.07 Oswald,sans-serif; text-transform:uppercase;
  letter-spacing:-.018em; margin:.2em 0 .36em; }
.gf-stop p { margin:.55em 0; }
.gf-stop .nrl-coach-line { padding:.6em .85em; border-radius:8px; background:#0a1629a6;
  line-height:1.35; font-size:inherit; margin:.65em 0; }
.gf-stop .gf-alert { color:#ffbcab; }
.gf-stop .gf-alert:empty { display:none; }
.gf-stop .gf-answers { display:flex; gap:10px; margin-top:.8em; }
.gf-stop button { border:1px solid #8291aa; border-radius:10px; flex:1 1 0; min-height:48px; min-width:44px;
  background:#273753; color:${C.text}; padding:.45em .62em; font:700 clamp(.98rem,2vw,1.17rem)/1.18 Oswald,sans-serif;
  text-transform:uppercase; touch-action:manipulation; cursor:pointer; }
.gf-stop button:first-child { background:${C.accent}; border-color:transparent; color:#070f20; }
.gf-stop button:focus-visible { outline:2px solid white; outline-offset:2px; }
.gf-stop button:active:not(:disabled) { transform: scale(var(--nrl-press)); transition: transform var(--nrl-dur-press) var(--nrl-ease-out); }
@media (max-height:350px) {
  .gf-stop { padding:10px 16px; width:min(580px,95vw); }
  .gf-stop p { margin:.35em 0; } .gf-stop .gf-answers { margin-top:8px; }
  .gf-stop .nrl-coach-line { margin:.4em 0; padding:.35em .65em; }
}
`;

export interface MatchCard {
  close: () => void;
  error: (message:string) => void;
}

export function matchCard(name:string, clock:string, title:string, text:string, mick:string,
  actions: [string, string, () => void][]): MatchCard {
  const dialog = el('dialog',{class:'gf-stop',attrs:{'data-nrl-gf-stop':name,'aria-label':title}});
  const alert = el('p',{class:'gf-alert',attrs:{role:'alert'}});
  const buttons = el('div',{class:'gf-answers'});
  dialog.append(el('style',{text:RULES}),el('div',{class:'gf-clock',text:clock}),el('h2',{text:title}));
  if (text) dialog.append(el('p',{text}));
  if (mick) dialog.append(coachLine(mick));
  dialog.append(alert,buttons);
  for (const [action,label,choose] of actions) {
    buttons.append(el('button',{text:label,attrs:{type:'button',['data-nrl-gf-'+action]:''},
      onClick:() => { if (dialog.open) choose(); }}));
  }
  dialog.oncancel = e => e.preventDefault();
  document.body.append(dialog);
  const closeDialog = showLandscapeDialog(dialog);
  return {
    error:message => { alert.textContent = message; },
    close:() => { closeDialog(); dialog.remove(); },
  };
}
