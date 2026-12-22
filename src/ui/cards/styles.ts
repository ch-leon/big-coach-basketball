import type { CardFamily } from '../../data/cards';
import { ensureLoopStyles } from '../clubLoop';
import { ensureStyles } from '../dom';
import { CARD_TIER_FRAMES } from './tierFrames';

export const CARD_FAMILY_COLOURS = {
  Squad: '#4aa3ff',
  Club: '#a98bff',
  Matchday: '#b8e64a',
  Special: '#ff5ca8',
} as const satisfies Record<CardFamily, string>;

export { CARD_TIER_FRAMES };

const STYLE_ID = 'nrl-cardpart-styles';

/** Install the shared theme, currency icon rules and card styles once. */
export function ensureCardPartStyles(): void {
  if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
  ensureStyles();
  ensureLoopStyles();
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = cardPartStyles;
  document.head.append(style);
}


export const cardPartStyles = `
.nrl-screen .nrl-player-card-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 148px), 1fr));
  justify-items: center; align-items: start; gap: 16px 8px; padding: 16px 6px 10px;
}
/* Fit a row of player cards above the dock on a landscape phone. */
@media (max-height: 480px) and (min-width: 540px) {
  .nrl-screen .nrl-player-card-grid { grid-template-columns: repeat(auto-fill, minmax(min(100%, 116px), 1fr)); gap: 12px 8px; padding: 12px 4px 8px; }
  .nrl-player-card-grid > .nrl-cardpart { zoom: 0.78; }
}
.nrl-cardpart {
  --nrl-cardpart-frame: var(--nrl-line-2);
  --nrl-cardpart-band-fill: var(--nrl-cardpart-family);
  --nrl-cardpart-radius: 12px;
  --nrl-cardpart-size: 148px;
  --nrl-cardpart-height: 208px;
  box-sizing: border-box;
  position: relative;
  display: inline-grid;
  flex: none;
  vertical-align: top;
  inline-size: var(--nrl-cardpart-size);
  max-inline-size: 100%;
  min-block-size: var(--nrl-cardpart-height);
  margin: 0;
  padding: 2px;
  border: 0;
  border-radius: var(--nrl-cardpart-radius);
  background: var(--nrl-cardpart-frame);
  box-shadow: 0 10px 24px rgba(0, 0, 0, .45);
  color: var(--nrl-text);
  font: 400 .6875rem / 1.3 var(--nrl-f-body);
  text-align: start;
  overflow-wrap: anywhere;
  transition: transform var(--nrl-dur-press) var(--nrl-ease-out), box-shadow var(--nrl-dur-press) ease;
}
button.nrl-cardpart { cursor: pointer; pointer-events: auto; }
button.nrl-cardpart[aria-disabled="true"] { cursor: default; }
button.nrl-cardpart:focus-visible { outline: 2px solid var(--nrl-accent); outline-offset: 4px; }
.nrl-cardpart[data-selected] {
  z-index: 1;
  transform: translateY(-10px);
  box-shadow: 0 0 0 2px var(--nrl-text), 0 0 0 6px rgba(255, 255, 255, .14), 0 18px 36px rgba(0, 0, 0, .6);
}
${Object.entries(CARD_FAMILY_COLOURS).map(([family, colour]) =>
    `.nrl-cardpart[data-family="${family}"] { --nrl-cardpart-family: ${colour}; }`).join('\n')}
${Object.entries(CARD_TIER_FRAMES).map(([tier, frame]) =>
    `${tier === 'holo' ? '.nrl-cardpart[data-five-star]' : `.nrl-cardpart[data-tier="${tier}"]`} { --nrl-cardpart-frame: ${frame}; }`).join('\n')}
.nrl-cardpart[data-bad-trait] { --nrl-cardpart-band-fill: var(--nrl-alert); }
.nrl-cardpart-inner {
  position: relative;
  display: flex;
  flex-direction: column;
  min-inline-size: 0;
  overflow: hidden;
  border-radius: calc(var(--nrl-cardpart-radius) - 2px);
  background: var(--nrl-panel);
}
.nrl-cardpart-band, .nrl-cardpart-ribbon {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0 5px;
  box-sizing: border-box;
  min-block-size: 22px;
  padding: 3px 8px;
  background: var(--nrl-cardpart-band-fill);
  color: var(--nrl-ink);
  font: 600 .6875rem / 1.12 var(--nrl-f-label);
  letter-spacing: .08em;
  text-transform: uppercase;
}
.nrl-cardpart-type { display: flex; gap: 5px; align-items: center; }
.nrl-cardpart-band-word { font-size: .5625rem; }
.nrl-cardpart-ribbon {
  min-block-size: 17px;
  padding-block: 2px;
  background: color-mix(in srgb, var(--nrl-cardpart-family) 10%, var(--nrl-panel));
  color: var(--nrl-cardpart-family);
  border-bottom: 1px solid var(--nrl-line);
  font-size: .5625rem;
}
.nrl-cardpart-glyph, .nrl-cardpart-icon {
  fill: none;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.7;
}
.nrl-cardpart-glyph { flex: none; width: 12px; height: 12px; stroke-width: 2.2; }
.nrl-cardpart-art {
  position: relative;
  isolation: isolate;
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  grid-template-rows: auto 1fr auto;
  align-items: start;
  gap: 2px 3px;
  box-sizing: border-box;
  min-block-size: 54px;
  overflow: hidden;
  padding: 4px 6px;
  background: radial-gradient(120% 95% at 50% 0%, color-mix(in srgb, var(--nrl-cardpart-family) 30%, var(--nrl-panel)), var(--nrl-panel) 78%);
  border-bottom: 1px solid var(--nrl-line);
}
.nrl-cardpart-icon, .nrl-cardpart-portrait, .nrl-cardpart-question, .nrl-cardpart-art > .nrl-gear-icon {
  position: absolute;
  z-index: -1;
  inset-inline: 0;
  margin-inline: auto;
}
.nrl-cardpart-art > .nrl-gear-icon { align-self: center; }
.nrl-cardpart[data-state="locked"] .nrl-cardpart-art > .nrl-gear-icon { opacity: .45; }
.nrl-cardpart-icon { align-self: center; width: 38px; height: 38px; color: var(--nrl-cardpart-family); }
.nrl-cardpart-portrait { inset-block-end: 0; width: 56px; height: 54px; object-fit: contain; object-position: bottom; image-rendering: pixelated; }
/* Finished art. The frame's height is fixed, so a picture that is still being painted moves nothing. */
.nrl-cardpart-art[data-has-picture] { display: block; flex: none; block-size: var(--nrl-cardpart-picture, 78px); min-block-size: 0; padding: 0; }
@media (orientation: landscape) and (max-height: 450px) {
  .nrl-cardpart-art[data-has-picture] { block-size: var(--nrl-cardpart-picture, 64px); }
}
.nrl-cardpart-picture {
  display: block; box-sizing: border-box; inline-size: 100%; block-size: 100%; padding: 3px 4px 2px;
  object-fit: contain; object-position: 50% 100%;
  opacity: 0; transition: opacity var(--nrl-dur-fast) var(--nrl-ease-out);
}
.nrl-cardpart-picture[data-fill] { padding: 0; object-fit: cover; }
.nrl-cardpart-picture[data-painted] { opacity: 1; }
.nrl-cardpart[data-state] .nrl-cardpart-picture { filter: saturate(.75) brightness(.85); }
.nrl-cardpart:is([data-state="locked"], [data-locked-art]) .nrl-cardpart-picture { filter: grayscale(1) brightness(.72); }
.nrl-cardpart-caption {
  display: flex; flex-wrap: wrap; align-items: center; gap: 0 6px;
  padding: 2px 8px; background: var(--nrl-ink); border-bottom: 1px solid var(--nrl-line);
}
.nrl-cardpart-caption > .nrl-cardpart-tag { order: -1; margin-inline-end: auto; padding-inline: 0; }
.nrl-cardpart-caption > .nrl-cardpart-pips { margin: 2px 0; }
.nrl-cardpart[data-tier="gold"] .nrl-cardpart-art::before {
  content: "";
  position: absolute;
  z-index: -2;
  inset: 0;
  background: conic-gradient(from 210deg at 72% 28%, transparent, rgba(255,214,110,.22), rgba(255,140,200,.12), rgba(120,200,255,.14), transparent);
}
.nrl-cardpart[data-five-star] .nrl-cardpart-art::before {
  background: repeating-linear-gradient(60deg, rgba(255,255,255,.07) 0 2px, transparent 2px 7px),
    conic-gradient(from 210deg at 72% 28%, transparent, rgba(255,214,110,.22), rgba(255,140,200,.12), rgba(120,200,255,.14), transparent);
}
.nrl-cardpart-position, .nrl-cardpart-tag, .nrl-cardpart-chip {
  justify-self: start;
  padding: 1px 3px;
  border-radius: 4px;
  background: var(--nrl-ink);
}
.nrl-cardpart-position {
  grid-area: 1 / 1;
  font: 400 1.1875rem / 1 var(--nrl-f-display);
  color: var(--nrl-text);
}
.nrl-cardpart-tag, .nrl-cardpart-chip {
  align-self: end;
  font: 600 .59375rem / 1.12 var(--nrl-f-label);
  letter-spacing: .06em;
  text-transform: uppercase;
}
.nrl-cardpart-tag { grid-area: 3 / 2; justify-self: end; color: var(--nrl-text-2); }
.nrl-cardpart[data-tier="rare"] .nrl-cardpart-tag { color: #dbe8ff; }
.nrl-cardpart[data-tier="gold"] .nrl-cardpart-tag { color: #f2c14e; }
.nrl-cardpart-chip { grid-area: 3 / 1; color: var(--nrl-text); }
.nrl-cardpart-chip[data-tone="upgrade"] { background: var(--nrl-text); color: var(--nrl-ink); }
.nrl-cardpart-chip[data-tone="new"] { color: var(--nrl-accent); box-shadow: inset 0 0 0 1px currentColor; }
.nrl-cardpart-pips { grid-area: 1 / 2; justify-self: end; display: flex; gap: 4px; margin: 4px 2px; }
.nrl-cardpart-pips > span {
  box-sizing: border-box;
  width: 7px;
  height: 7px;
  transform: rotate(45deg);
  border: 1px solid var(--nrl-text);
  background: var(--nrl-ink);
}
.nrl-cardpart-pips > [data-pip="on"] { background: var(--nrl-text); }
.nrl-cardpart-pips > [data-pip="off"] { opacity: .55; }
.nrl-cardpart-pips > [data-pip="next"] {
  animation-name: var(--nrl-cardpart-pulse, nrl-cardpart-pulse);
  animation-duration: 1.2s;
  animation-timing-function: ease-in-out;
  animation-iteration-count: infinite;
}
.nrl-cardpart-body { display: grid; align-content: start; gap: 3px; flex: 1; padding: 6px 8px 4px; }
.nrl-cardpart-title {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
  font: 700 .875rem / 1.08 var(--nrl-f-label);
  letter-spacing: .03em;
  text-transform: uppercase;
}
.nrl-cardpart-facts, .nrl-cardpart-foot, .nrl-cardpart-prices, .nrl-cardpart-price {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
}
.nrl-cardpart-facts {
  gap: 2px 5px;
  color: var(--nrl-text-2);
  font: 500 .625rem / 1.3 var(--nrl-f-num);
}
.nrl-cardpart-pill {
  padding: 0 4px;
  border-radius: 999px;
  background: var(--nrl-raised);
  box-shadow: inset 0 0 0 1px var(--nrl-line);
  color: var(--nrl-text);
}
.nrl-cardpart-pill[data-tone="positive"] { color: var(--nrl-pos); }
.nrl-cardpart-pill[data-tone="caution"] { color: var(--nrl-neg); }
.nrl-cardpart-effect { color: var(--nrl-text-2); }
.nrl-cardpart-hint { color: var(--nrl-muted); font-size: .625rem; line-height: 1.25; }
.nrl-cardpart-foot { gap: 3px 5px; justify-content: space-between; padding: 0 8px 6px; }
.nrl-cardpart-promise {
  color: var(--nrl-cardpart-family);
  font: 600 .59375rem / 1.15 var(--nrl-f-label);
  letter-spacing: .08em;
  text-transform: uppercase;
}
.nrl-cardpart-prices { display: inline-flex; gap: 3px; max-inline-size: 100%; }
.nrl-cardpart-price {
  box-sizing: border-box;
  max-inline-size: 100%;
  gap: 2px 4px;
  padding: 3px 5px;
  border-radius: 6px;
  background: var(--nrl-raised);
  color: var(--nrl-text);
  font: 700 .6875rem / 1.15 var(--nrl-f-num);
}
.nrl-cardpart-price[data-price-tone="free"] {
  background: transparent;
  color: var(--nrl-text-2);
  box-shadow: inset 0 0 0 1px var(--nrl-line-2);
}
.nrl-cardpart-price[data-price-tone="pays"], .nrl-cardpart-price[data-price-tone="short"] {
  color: var(--nrl-cardpart-price-tone);
  background: color-mix(in srgb, var(--nrl-cardpart-price-tone) 12%, var(--nrl-panel));
  box-shadow: inset 0 0 0 1px color-mix(in srgb, currentColor 45%, var(--nrl-panel));
}
.nrl-cardpart-price[data-price-tone="pays"] { --nrl-cardpart-price-tone: var(--nrl-pos); }
.nrl-cardpart-price[data-price-tone="short"] { --nrl-cardpart-price-tone: var(--nrl-neg); }
.nrl-cardpart-prices .nrl-loop-icon { width: 10px; height: 12.5px; }
.nrl-cardpart-prices .nrl-loop-was, .nrl-cardpart-facts .nrl-loop-was { opacity: 1; color: var(--nrl-muted); }
.nrl-cardpart-prices[data-price-form="short"] .nrl-loop-label {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}
.nrl-cardpart-prices[data-price-form="long"] .nrl-loop-amount { flex-wrap: wrap; white-space: normal; }

.nrl-cardpart-foil {
  position: absolute;
  inset: 0;
  pointer-events: none;
  background: linear-gradient(115deg, transparent 32%, rgba(255,255,255,.24) 45%, rgba(255,255,255,.06) 52%, transparent 64%);
  background-size: 260% 100%;
  /* Keep the sweep from washing out muted words. */
  opacity: .12;
  animation-name: var(--nrl-cardpart-sweep, nrl-cardpart-sweep);
  animation-duration: 3.6s;
  animation-timing-function: ease-in-out;
  animation-iteration-count: infinite;
}
.nrl-cardpart[data-five-star] .nrl-cardpart-foil {
  background-image: linear-gradient(115deg, transparent 22%, rgba(255,190,235,.32) 38%, rgba(190,230,255,.34) 50%, rgba(255,240,180,.3) 62%, transparent 78%);
  animation-duration: 2.4s;
}
.nrl-cardpart[data-state] :is(.nrl-cardpart-icon, .nrl-cardpart-portrait) { opacity: .45; }
.nrl-cardpart[data-state] .nrl-cardpart-foil { display: none; }
.nrl-cardpart[data-state] .nrl-cardpart-band {
  background: color-mix(in srgb, var(--nrl-cardpart-band-fill) 23%, var(--nrl-panel));
  color: var(--nrl-text);
}
.nrl-cardpart-reason {
  position: relative;
  margin: 0 5px 5px;
  padding: 3px 5px;
  border-radius: 6px;
  background: var(--nrl-ink);
  color: var(--nrl-neg);
  box-shadow: inset 0 0 0 1px color-mix(in srgb, currentColor 50%, var(--nrl-ink));
  font-size: .65625rem;
}
.nrl-cardpart[data-state="locked"] .nrl-cardpart-reason { color: var(--nrl-text-2); }
.nrl-cardpart-stamp {
  position: absolute;
  inset-inline: 12px;
  inset-block-start: 42px;
  transform: rotate(-8deg);
  padding: 2px 0;
  border: 2px solid var(--nrl-text);
  border-radius: 6px;
  background: var(--nrl-ink);
  text-align: center;
  text-transform: uppercase;
  font: 400 1.1875rem / 1 var(--nrl-f-display);
}
.nrl-cardpart[data-state="uncollected"] .nrl-cardpart-inner,
.nrl-cardpart[data-state="uncollected"] .nrl-cardpart-art { background: var(--nrl-ink); }
.nrl-cardpart[data-state="uncollected"] .nrl-cardpart-art { flex: 1; border: 0; }
.nrl-cardpart-question {
  align-self: center;
  width: max-content;
  color: var(--nrl-muted);
  font: 400 1.375rem / 1 var(--nrl-f-display);
}

.nrl-cardpart-mini {
  --nrl-cardpart-radius: 9px;
  --nrl-cardpart-size: 62px;
  --nrl-cardpart-height: 86px;
  box-shadow: 0 6px 14px rgba(0,0,0,.55);
}
.nrl-cardpart-mini .nrl-cardpart-band { min-block-size: 0; padding: 2px 3px; font-size: .5625rem; letter-spacing: .03em; }
.nrl-cardpart-mini .nrl-cardpart-glyph { display: none; }
.nrl-cardpart-mini .nrl-cardpart-art { min-block-size: 38px; padding: 2px 3px; grid-template-columns: minmax(0, 1fr) auto; }
.nrl-cardpart-mini .nrl-cardpart-portrait { width: 38px; height: 38px; image-rendering: auto; }
.nrl-cardpart-mini .nrl-cardpart-art > .nrl-gear-icon { width: 32px; height: 32px; }
.nrl-cardpart-mini .nrl-cardpart-icon { width: 24px; height: 24px; }
.nrl-cardpart-mini .nrl-cardpart-pips { gap: 2px; margin: 2px 1px; }
.nrl-cardpart-mini .nrl-cardpart-pips > span { width: 5px; height: 5px; }
.nrl-cardpart-mini .nrl-cardpart-body { gap: 0; padding: 3px 4px; }
.nrl-cardpart-mini .nrl-cardpart-title { font-size: .59375rem; font-weight: 600; line-height: 1.1; }
.nrl-cardpart-mini .nrl-cardpart-chip { grid-column: 1 / -1; font-size: .5rem; }
.nrl-cardpart-mini .nrl-cardpart-reason { margin-inline: 2px; padding-inline: 2px; font-size: .59375rem; }
.nrl-cardpart-mini .nrl-cardpart-stamp { inset-inline: 3px; inset-block-start: 25px; font-size: .625rem; }

.nrl-cardpart-back { background: ${CARD_TIER_FRAMES.common}; }
.nrl-cardpart-back .nrl-cardpart-inner {
  display: grid;
  place-items: center;
  background: repeating-linear-gradient(135deg, #111b38 0 9px, var(--nrl-navy) 9px 18px);
  box-shadow: inset 0 0 0 6px var(--nrl-navy), inset 0 0 0 8px rgba(255,107,26,.6);
}
.nrl-cardpart-back.nrl-cardpart-mini .nrl-cardpart-inner {
  box-shadow: inset 0 0 0 3px var(--nrl-navy), inset 0 0 0 4px rgba(255,107,26,.6);
}
.nrl-cardpart-mark { text-align: center; text-transform: uppercase; font: 400 1.0625rem / .95 var(--nrl-f-display); }
.nrl-cardpart-mark > span { display: block; color: var(--nrl-accent); }
.nrl-cardpart-mini .nrl-cardpart-mark { font-size: .5rem; }

@keyframes nrl-cardpart-sweep {
  0% { background-position: 160% 0; }
  60%, 100% { background-position: -60% 0; }
}
@keyframes nrl-cardpart-pulse {
  0%, 100% { box-shadow: 0 0 0 0 transparent; }
  50% { box-shadow: 0 0 0 3px rgba(255,255,255,.35); }
}
@media (prefers-reduced-motion: reduce) {
  .nrl-cardpart {
    --nrl-cardpart-sweep: none;
    --nrl-cardpart-pulse: none;
    transition-duration: 0s;
  }
  .nrl-cardpart-picture { transition-duration: 0s; }
  .nrl-cardpart-foil { display: none; }
}
`;
