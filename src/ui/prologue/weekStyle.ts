import { COLOR_TOKENS as C } from '../tokens';

export const WEEK_CSS = `
.nrl-title-main.gf-week { display: grid; grid-template-columns: 41% minmax(0,1fr); height: min(100dvh, 680px);
  max-width: 1152px; min-height: 280px; background: ${C.navy}; font-size: .93rem; line-height: 1.35; }
.gf-base { position:relative; isolation:isolate; overflow:hidden; display:flex; flex-direction:column;
  padding: max(14px, var(--nrl-safe-t,0px)) 5% max(10px, var(--nrl-safe-b,0px)) max(5%,var(--nrl-safe-l,0px)); }
.gf-base > img, .gf-base::before { position:absolute; inset:0; width:100%; height:100%; object-fit:cover; image-rendering:pixelated; z-index:-2; }
.gf-base::before { content:''; background:linear-gradient(180deg, ${C.ink}ef 0%, ${C.ink}75 20%, transparent 42%, transparent 51%, ${C.ink}ee 82%, ${C.ink} 100%); z-index:-1; }
.gf-base h2, .gf-story h2 { font:700 clamp(1.45rem,3.5vw,2.8rem)/1.08 Oswald,sans-serif; letter-spacing:-.02em; text-transform:uppercase; margin:0; }
.gf-base h2 { font-size:clamp(1.15rem,3.25vw,2.25rem); text-shadow:0 1px 4px ${C.ink}; }
.gf-base .gf-kicker { color:#ffdf90; }
.gf-board { margin-top:auto; font:600 .95rem/1.3 Inter,sans-serif; text-shadow:0 1px 3px ${C.ink}; }
.gf-board p { margin:4px 0 10px; }
.gf-explore { display:flex; border-top:1px solid #ffffff44; }
.gf-explore .nrl-title-btn { flex:1; color:${C.text}; padding:0 4px; font-size:.85rem; }
.gf-explore [aria-pressed=true] { color:${C.accent}; }
.gf-desk { display:flex; flex-direction:column; min-height:0; min-width:0;
  padding:var(--nrl-safe-t,0px) max(4%,var(--nrl-safe-r,0px)) max(12px,var(--nrl-safe-b,0px)) 4%; }
.gf-bar { display:flex; align-items:center; gap:8px; border-bottom:1px solid ${C.line}; flex:none; }
.gf-bar .nrl-title-btn { margin-left:auto; white-space:nowrap; }
.gf-dates { display:flex; gap:3px; width:32%; }
.gf-dates i { background:${C.raised}; height:4px; flex:1; border-radius:2px; }
.gf-dates .gf-past { background:${C.pos}; }
.gf-dates .gf-now { background:${C.accent}; }
.gf-story { display:flex; flex:1 1 auto; flex-direction:column; gap:clamp(10px, 2.8vh, 20px);
  min-height:0; padding:clamp(10px, 3.5vh, 24px) 0; overflow-y:auto; overscroll-behavior:contain; }
.gf-story > * { flex:none; }
.gf-story > :first-child { margin-top:auto; }
.gf-story > :last-child { margin-bottom:auto; }
.gf-story p { color:${C.text2}; margin:0; }
.gf-story .nrl-coach-line { font-size:.88rem; }
.gf-picks { display:grid; gap:9px; grid-template-columns:repeat(2,minmax(0,1fr)); }
.gf-picks .nrl-title-btn { display:flex; flex-direction:column; min-width:0; align-items:flex-start; text-align:left;
  align-self:stretch; justify-content:center; white-space:normal; gap:4px; font-size:1.05rem; line-height:1.14;
  padding:12px; box-shadow:inset 0 0 0 1px #364665; background:${C.raised}; }
@media (hover: hover) and (pointer: fine) {
  .gf-picks .nrl-title-btn:hover { box-shadow:inset 0 0 0 2px ${C.accent}; }
}
.gf-picks .nrl-title-btn span { color:${C.accent}; }
.gf-picks small, .gf-caption { color:${C.text2}; font:400 .8rem/1.3 Inter,sans-serif; letter-spacing:0; text-transform:none; }
.gf-picks .gf-portrait { height:48px; }
.gf-comment { color:${C.pos}; font-weight:700; }
.gf-person { display:flex; gap:10px; align-items:center; }
.gf-person b, .gf-person small { display:block; }
.gf-portrait { height:50px; width:auto; image-rendering:pixelated; }
.gf-squad { display:grid; grid-template-columns:repeat(auto-fit,minmax(190px,1fr)); gap:8px; }
.gf-squad .gf-person { padding:6px; border-bottom:1px solid ${C.line}; font-size:.9rem; }
.gf-squad .gf-portrait { height:40px; }
.gf-tag { font:700 .75rem/1.3 'JetBrains Mono', monospace; text-transform:uppercase; color:${C.accent}; }
.gf-base-link { display:flex; align-items:center; gap:12px; }
.gf-base-link img { width:22%; max-width:110px; image-rendering:pixelated; }
.gf-desk .gf-error { margin:4px 0 0; color:${C.neg}; }
.gf-desk .gf-cta { flex:none; }
@media (max-height: 480px) {
  .nrl-title-main.gf-week { font-size:.835rem; }
  .gf-board { font-size:.82rem; }
  .gf-board p { margin:3px 0 5px; }
  .gf-story { gap:10px; padding:10px 0; }
  .gf-base { padding-block:10px max(4px,var(--nrl-safe-b,0px)); }
  .gf-story .nrl-coach-line { font-size:.77rem; }
  .gf-picks .nrl-title-btn { padding:9px; font-size:.9rem; }
  .gf-picks small, .gf-caption { font-size:.75rem; }
  .gf-picks .gf-portrait { height:36px; }
}
@media (max-width: 700px), (max-height: 350px) {
  .gf-board { font-size:.76rem; }
  .gf-story { gap:7px; }
  .gf-story h2 { font-size:1.3rem; }
  .gf-dates { width:23%; }
  .gf-explore .nrl-title-btn { font-size:.73rem; }
  .gf-picks .nrl-title-btn { padding:7px; }
  .gf-picks .gf-portrait { height:30px; }
  .gf-base .gf-kicker { letter-spacing:0; }
  .gf-picks .nrl-title-btn span { font-size:.82rem; letter-spacing:.02em; overflow-wrap:anywhere; }
  .gf-desk { padding-bottom:max(6px,var(--nrl-safe-b,0px)); }
}
@media (max-aspect-ratio: 5/4) {
  .nrl-title-main.gf-week { grid-template-columns:1fr; grid-template-rows:38% minmax(0,1fr); min-height:620px; height:100dvh; }
}
`;
