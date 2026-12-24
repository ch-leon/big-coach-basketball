// src/ui/tokens.ts — the SuperCOOKED colour tokens (docs/specs/ui-supercooked.md §2;
// the keys are Broadcast Quiet's, docs/specs/ui-broadcast-quiet.md) as values, so code
// that cannot read a CSS custom property can still use them: the brand (src/brand.ts)
// and, through it, index.html, the PWA manifest and the icons. dom.ts's stylesheet
// writes each one out as its --nrl-* property; this is the only copy of the palette.
// No DOM, no Phaser: vite.config.ts imports it through the brand.

export const COLOR_TOKENS = {
  /** The darkest field: the dock, the title, loading, club setup and the match bars. */
  ink: '#05070d',
  navy: '#0b1220',
  panel: '#121a2e',
  raised: '#1a2540',
  button: '#1a2540',
  line: '#222c45',
  me: '#1a2540', // your row: with a 3px inset accent bar on its left (dom.ts .nrl-me)
  sheet: 'rgba(11, 18, 32, 0.98)',
  text: '#ffffff',
  text2: '#c8cdd8',
  muted: '#8f98ab',
  /** The orange: the one primary a screen. */
  accent: '#ff6b1a',
  onAccent: '#0b1220',
  pos: '#14c38e',
  neg: '#ff8a3d',
  alert: '#ff3b1f',
  win: '#14c38e', // navy text on it (onAccent), not white
  injured: '#5a2430',
  bench: '#3a6ea5',
  out: '#b03a2e',
  fitGood: '#14c38e',
  fitOk: '#ff8a3d',
  fitBad: '#ff3b1f',
  home: '#ff6b1a',
  away: '#14c38e',
  /** An empty star (parts.ts stars). */
  starEmpty: '#3a4566',
} as const;

export type ColorToken = keyof typeof COLOR_TOKENS;

// How a player card moves (ui-cards §8). Used by the Web Animations API.
export const CARD_MOTION = {
  dealGap: 120, deal: 320, flip: 260, goldWait: 400, goldFlash: 180,
  lift: 120, take: 420, slotRing: 300, play: 380, burst: 400, effect: 500,
  duplicate: 300, levelFlash: 120, stamp: 200,
  recovery: 500, wash: 700, laneGap: 100,
  staffTag: 250, staffDrop: 200, staffArrival: 350,
  fade: 180,
  easeOut: 'ease-out',
  takeCurve: 'cubic-bezier(.2,.8,.2,1)',
  overshoot: 'cubic-bezier(.2,.8,.25,1.45)',
  // Score lead-in followed by the reference timings from panel entrance.
  fullTimeLadder: {
    scoreLead: 3000,
    panel: 300, liftAt: 490, lift: 120, slide: 500, shuffleLag: 100,
    numbersAt: 770, glowAt: 840, glow: 500, tagsAt: 1260,
    finalsPillAt: 1400, chipAt: 1750, pop: 200,
    curve: 'cubic-bezier(.23,1,.32,1)',
  },
} as const;

// Signing on Recruit (docs/design/cards/69-motion-recruit-sign.html), from the tap on Sign ▸.
// The card's lift (lift), flight (take) and the Squad tab's ring (slotRing) are CARD_MOTION's;
// the cash counts in the strip in WEEK_START_MOTION.count.
export const RECRUIT_SIGN_MOTION = {
  press: 120, stampAt: 60, liftAt: 520, gauge: 300, close: 300,
  closeCurve: 'cubic-bezier(.23,1,.32,1)',
} as const;

// Week Start follows the reference's order, with more time between beats on the phone.
export const WEEK_START_MOTION = {
  chip: 220, productionAt: 690, gap: 220, pop: 150, launch: 300,
  flight: 620, countAt: 880, count: 460, glow: 450, coinGap: 60, cashGap: 150,
  levelAt: 2600, rise: 390, stampAt: 450, stamp: 230, squadAt: 1150, squadFlight: 490,
  receiptAt: 4400, receiptFade: 280, receiptHold: 4000,
} as const;
