export const LOCAL_CSS = `
#ui-root:has(> .gf-local) > [inert] { visibility: hidden; }
.gf-local { position: fixed; inset: 0; pointer-events: auto; z-index: 110; color: var(--nrl-text);
  background: linear-gradient(#10192a73, #10192a00 27% 66%, #10192a87);
  padding: max(8px, env(safe-area-inset-top)) max(12px, env(safe-area-inset-right)) max(8px, env(safe-area-inset-bottom)) max(12px, env(safe-area-inset-left)); }
.gf-local-area { display: flex; align-items: center; justify-content: center; height: 100%; }
.gf-local-ground { width: min(100%, 840px); display: flex; flex-direction: column; justify-content: space-between; gap: 16px; height: 100%; overflow: auto; }
.gf-local-strip, .gf-local-bottom, .gf-local-panel { background: var(--nrl-sheet); border: 1px solid var(--nrl-line-2); border-radius: 14px;
  box-shadow: 0 5px 24px #07162352; padding: 9px 14px; }
.gf-local-panel { width: min(100%, 730px); max-height: 100%; overflow: auto; box-sizing: border-box; overscroll-behavior: contain; }
.gf-local-strip, .gf-local-title, .gf-local-actions, .gf-local-controls { display: flex; align-items: center; gap: 10px; }
.gf-local-strip { padding-block: 6px; align-self: center; max-width: 100%; box-sizing: border-box; font-size: .8rem; }
.gf-local-strip img { width: 42px; image-rendering: pixelated; }
.gf-local-strip div { min-width: 0; overflow-wrap: anywhere; }
.gf-local h2:not(.nrl-paywall-brand) { margin: 0; font: 700 1.2rem/1.1 var(--nrl-f-label); text-transform: uppercase; }
.gf-local .nrl-num { white-space: nowrap; color: var(--nrl-pos); font-size: 1rem; }
.gf-local .nrl-btn { min-height: 44px; touch-action: manipulation; }
.gf-local-strip .nrl-btn, .gf-local-actions { flex-shrink: 0; }
.gf-local-caption { text-align: center; margin: 6px 0 0; color: var(--nrl-text-2); font-size: .78rem; }
.gf-local-controls { justify-content: space-between; }
.gf-local-actions { gap: 6px; }
.gf-local-actions .nrl-btn { padding-inline: 12px; }
.gf-local-title { justify-content: space-between; margin-bottom: 8px; }
.gf-local-options { display: grid; gap: 8px; grid-template-columns: repeat(2, minmax(0, 1fr)); }
.gf-local .gf-local-choice { display: flex; align-items: center; height: auto; gap: 10px; background: var(--nrl-panel); border: 1px solid var(--nrl-line-2); justify-content: flex-start;
  padding: 10px; text-align: left; white-space: normal; overflow-wrap: anywhere; }
.gf-local-choice img { width: clamp(42px, 8vw, 74px); height: 64px; object-fit: contain; image-rendering: pixelated; flex-shrink: 0; }
.gf-local-choice div { display: grid; gap: 4px; line-height: 1.15; }
.gf-local-choice small { color: var(--nrl-text-2); font-size: .78rem; font-weight: 400; }
.gf-local-choice span { color: var(--nrl-accent); font-size: .9rem; }
.gf-local-error:not(:empty) { color: var(--nrl-neg); padding: 0 0 8px; }
.gf-local-offer .nrl-paywall { gap: 7px; }
.gf-local-offer .nrl-paywall-foot { justify-content: space-evenly; gap: 2px; }
.gf-local-offer .nrl-paywall-foot .nrl-btn { padding-inline: 6px; }
.gf-local-offer .nrl-paywall-tier-line { flex: 1; }
.gf-local-offer .nrl-paywall-tier { display: grid; grid-template-columns: 1fr auto; grid-template-rows: auto 1fr auto; gap: 5px; align-items: center; }
.gf-local-offer .nrl-paywall-tier > :is(.nrl-paywall-tier-line, .nrl-paywall-webprice, .nrl-btn) { grid-column: 1 / -1; }
.gf-local-offer .nrl-paywall-price { grid-area: 1 / 2; margin: 0; }
.gf-local-offer .nrl-paywall-note { color: var(--nrl-text-2); text-align: center; }
.gf-local-offer .nrl-paywall-club .nrl-btn { margin-left: auto; flex-shrink: 0; }
.gf-local-offer .nrl-paywall-club img { flex-shrink: 0; }
.gf-local-offer .nrl-paywall-tier > :nth-last-child(2) { margin-bottom: 0; }
/* Let the coach see the empty ground before the buttons become interactive. */
.gf-local-arrival {
  animation: gf-local-hello var(--nrl-dur-sheet) var(--nrl-ease-out) backwards;
  animation-delay: 1.2s;
}
@keyframes gf-local-hello { from { opacity: 0; transform: translateY(var(--nrl-rise)); visibility: hidden; } }
@media(max-width: 680px), (max-height: 340px) {
  .gf-local-panel { padding: 6px 10px; }
  .gf-local-offer .nrl-paywall-tier { padding: 6px 8px; }
  .gf-local-offer .nrl-paywall { gap: 4px; }
  .gf-local-offer .nrl-paywall-brand { font-size: 1.2rem; }
  .gf-local-offer .nrl-paywall-club { gap: 6px; }
  .gf-local-offer .nrl-paywall-club .nrl-paywall-lead { line-height: 1.2; }
  .gf-local-offer .nrl-paywall-club img { width: 40px; }
  .gf-local .gf-local-choice { gap: 5px; padding: 6px; }
  .gf-local-controls { flex-wrap: wrap; gap: 5px; }
  .gf-local-actions { flex: 1; }
  .gf-local-actions .nrl-btn { flex: 1; }
}
@media(max-width: 480px) { .gf-local-options { grid-template-columns: 1fr; } .gf-local-strip { flex-wrap: wrap; } }
`;
