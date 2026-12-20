// tests/match/view/commentary.test.ts — the ticker's lines for the live sim (N15.2):
// every kind live.ts emits has lines of its own, three or more; the same seed reads
// the same; no line is wider than the ticker at 844×390.
// The catch/scoop counts come from seeds played on the 100m field.
import '../../helpers/onField100';
import { describe, it, expect } from 'vitest';
import { Commentator, LINES, TICKER_FIT_CHARS, fillLine, lineKey, shortName, summaryLines, variantIndex } from '../../../src/match/view/commentary';
import { LiveSim } from '../../../src/match/league/live';
import { sideSheet } from '../../../src/match/balance/measure';
import { CALL_LABEL, COACH_CALLS } from '../../../src/match/league/calls';
import { PRESET_LABEL } from '../../../src/match/league/presets';
import { PLAY_LIST } from '../../../src/data/plays';
import { playShortTitle } from '../../../src/match/league/plays';
import { FIRST_NAMES, SURNAMES } from '../../../src/data/names';
import { LADDER_NAME_MAX } from '../../../src/ui/screens/fixtures';
import type { Side, SimEvent } from '../../../src/match/core/snapshot';
import type { MatchEvent, MatchResult } from '../../../src/sim/events';

/** Every event kind the live sim emits, read off its source: a kind added there without lines fails here. */
const LIVE_SRC = (Object.values(import.meta.glob(['../../../src/match/league/live.ts', '../../../src/match/league/live/*.ts'], { query: '?raw', import: 'default', eager: true })) as string[]).join('\n');
function emittedKinds(): string[] {
  const src = LIVE_SRC;
  const kinds = new Set<string>();
  // this.emit(<kind>, ...): the first argument's string literals (one is a ternary of two kinds).
  for (const m of src.matchAll(/this\.emit\(([^,]+),/g)) for (const k of m[1]!.matchAll(/'([a-z0-9-]+)'/g)) kinds.add(k[1]!);
  // Events pushed whole (a call paying off).
  for (const m of src.matchAll(/events\.push\(\{[^}]*kind: '([a-z0-9-]+)'/g)) kinds.add(m[1]!);
  return [...kinds].sort();
}

const linesFor = (kind: string): string[] => Object.keys(LINES).filter((k) => k === kind || k.startsWith(`${kind}:`));

const ev = (kind: string, extra: Partial<SimEvent> = {}): SimEvent => ({ tick: 500, kind, text: `(the sim's own ${kind} text)`, side: 'home', slot: 3, player: 'Jarrah Kavanagh', ...extra });
/** An event that names nobody (a dead ball, the whistle): no player, and no side unless given. */
const nobody = (kind: string, extra: Partial<SimEvent> = {}): SimEvent => {
  const e = ev(kind, extra);
  delete e.player;
  delete e.slot;
  if (!extra.side) delete e.side;
  return e;
};

/** One event per kind and detail the sim emits, as live.ts makes them (who it names, what detail it carries). */
const SAMPLES: SimEvent[] = [
  ev('kickoff'), ev('drop-out'),
  ...(['carry', 'no-release', 'breakdown', 'incomplete', 'spill', 'intercept', 'recalled'] as const)
    .map(outcome => ev('card-week-play', { cardWeekPlay: { play: 'offload', outcome, matched: true, turnover: false,
      passer: { key: 'p', slot: 7, name: 'Lee King' }, target: { key: 'f', slot: 0, name: 'Jack West' },
      receiver: { key: 'f', slot: 0, name: 'Jack West' }, metres: 8 } })),
  ...(['out-of-range', 'unavailable', 'tackled', 'interrupted'] as const)
    .map(noReleaseReason => ev('card-week-play', { cardWeekPlay: { play: 'cut-out-winger', outcome: 'no-release',
      noReleaseReason, matched: true, turnover: false, passer: { key: 'h', slot: 5, name: 'Lee King' },
      target: { key: 'w', slot: 1, name: 'Jack West' } } })),
  ...['long', 'bomb', 'grubber', 'chip', 'cross-field'].map((d) => ev('kick', { detail: d })),
  ev('set-start'), ev('regather'), ev('drop'), ev('40-20'), ev('on-full'),
  // Kick contests (#99).
  ev('regather', { detail: 'contest' }), ev('drop', { detail: 'knock-on' }), ev('loose-ball'), ev('loose-ball', { detail: 'in-goal' }), ev('set-start', { detail: 'scramble' }), ev('regather', { detail: 'scramble' }),
  ev('touch', { detail: 'kick' }), ev('touch', { detail: 'penalty' }), ev('touch', { detail: 'bundled' }),
  nobody('touch', { detail: 'loose' }), nobody('touch'),
  nobody('dead-ball', { detail: '20m' }), ev('dead-ball', { detail: '20m' }), ev('dead-ball'),
  nobody('dead-ball', { detail: 'drop-out' }), ev('dead-ball', { detail: 'held' }),
  nobody('dead-ball'),
  ev('charge-down'), ev('handover'), ev('six-again'), ev('goal-line-stand'), ev('quick-ptb'), ev('slow-ptb'), ev('dart'),
  ev('line-break'), ev('step'), ev('fend'), ev('break-tackle'), ev('break-tackle', { detail: 'wrestle' }), ev('offload'), ev('cut-out'),
  ev('dummy-pass', { detail: 'bite' }), ev('dummy-pass', { detail: 'square' }),
  ev('tackle'), ev('tackle', { trait: 'Wrecking Ball II' }), ev('big-hit'), ev('run-down'), ev('held-up'), ev('intercept'), ev('gamble'), ev('strip'),
  ev('tackle', { detail: 'try-saver' }), ev('cover-miss'),
  // Ball-watching (#1203): only the moment he is caught out is said; the start is the lab's.
  ev('lapse', { detail: 'caught' }),
  ev('loose'), nobody('loose'), ev('error'), ev('error', { detail: 'contact' }),
  ev('gassed'), ev('blown'), ev('injury'), ev('interchange'),
  ev('fresh-impact', { detail: 'carry' }), ev('fresh-impact', { detail: 'tackle' }),
  ev('advantage'), ev('advantage-over'),
  ev('error', { detail: 'forward-pass' }),
  ...['knock-on', 'forward-pass'].flatMap(detail => [ev('scrum', { detail }),
    nobody('advantage', { detail, side: 'away' }), nobody('advantage-over', { detail, side: 'away' })]),
  nobody('advantage-over', { detail: 'tackle-zero', side: 'home' }),
  ev('scrum-feed'), ev('scrum-win', { detail: 'retained' }), ev('scrum-win', { detail: 'steal' }),
  ev('scuffle'), ev('scuffle-win'), ev('scuffle-draw'), ev('penalty', { detail: 'scuffle' }),
  ev('penalty', { detail: 'offside' }), ev('penalty', { detail: 'offside', recalled: true }), ev('penalty', { detail: 'high' }),
  ...['goal', 'tap', 'touch'].map((d) => ev('penalty-choice', { detail: d })), ev('tap'),
  ...['penalty', '20m'].map((d) => ev('quick-tap', { detail: d })),
  ...['high', 'professional', 'repeat', 'offside', 'scuffle'].map((d) => ev('sin-bin', { detail: d })), ev('sin-bin-return'),
  ev('try'), ev('try', { detail: 'bonus' }),
  ...['conversion', 'penalty-goal', 'field-goal'].flatMap((k) => ['good', 'missed'].map((d) => ev(k, { detail: d }))), ev('drop-goal'),
  ...COACH_CALLS.flatMap((c) => [ev('coach-call', { detail: c }), nobody('call-paid', { detail: c, side: 'home' })]),
  ev('plan', { detail: 'kick-chase/compressed' }),
  // Chasing late (#651).
  ev('chase', { detail: '6' }),
  // Set plays (#326): a coach's call, the launch, the breakdown, and one paying off.
  ev('coach-call', { detail: 'set-play:block-play' }), ev('set-play', { detail: 'block-play' }), ev('set-play', { detail: 'tap-rambo' }),
  ev('play-breaks-down', { detail: 'cut-out-winger' }), nobody('call-paid', { detail: 'set-play', side: 'home' }),
  ...['signature-play', 'signature-breakdown', 'signature-success'].map(kind => ev(kind, { detail: 'posts-charge' })),
  // Flat chat (#1581): fired (the coach's or his own) and came off.
  ev('special', { detail: 'flat-chat' }), ev('special', { detail: 'flat-chat:coach' }), ev('special-success', { detail: 'flat-chat' }),
  nobody('siren'),
  nobody('half-time', { side: 'home' }), nobody('golden-point', { side: 'home' }),
  nobody('full-time', { side: 'home' }), nobody('full-time', { side: 'home', detail: 'golden-point' }),
];

it('keeps a called prop carry without a named pair out of the ticker', () => {
  const c = new Commentator(1, { home: 'Home', away: 'Away' });
  const e = ev('card-week-play', { cardWeekPlay: { play: 'offload', outcome: 'no-release',
    matched: false, turnover: false, passer: { key: 'p', slot: 7, name: 'Lee King' } } });
  expect(c.said(e)).toEqual([]);
  e.cardWeekPlay!.support = { key: 'f', slot: 0, name: 'Jack West' };
  expect(c.line(e)).not.toBe('');
});

describe('the lines', () => {
  it('gives handling advantage to the recovering side and distinguishes a forward pass, tackle zero and a stolen feed', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const c = new Commentator(seed, { home: 'Lions', away: 'Roos' });
      for (const cause of ['knock-on', 'forward-pass']) {
        const advantage = c.line(nobody('advantage', { side: 'away', detail: cause }));
        expect(advantage).toMatch(/Roos/);
        expect(advantage).not.toMatch(/offside|Lions/i);
        expect(c.line(nobody('advantage-over', { side: 'away', detail: cause }))).toMatch(/Roos/);
      }
      expect(c.line(ev('error', { detail: 'forward-pass' }))).toMatch(/forward/i);
      expect(c.line(nobody('advantage-over', { side: 'home', detail: 'tackle-zero' }))).toMatch(/tackle zero/i);
      expect(c.said(ev('scrum-win', { detail: 'steal' }))[0]).toMatchObject({ important: true });
    }
  });
  it('uses explicit catch/pickup detail even when the previous ball frame suggests the opposite', () => {
    expect(lineKey(ev('set-start', { detail: 'gathered' }), true)).toBe('set-start:gathered');
    expect(lineKey(ev('set-start', { detail: 'caught' }), false)).toBe('set-start:caught');
    expect(lineKey(ev('set-start', { detail: 'scramble' }), true)).toBe('set-start:scramble');
    expect(lineKey(ev('set-start'), true)).toBe('set-start:caught');
    expect(lineKey(ev('set-start'), false)).toBe('set-start:gathered');
  });

  it('cover every kind the live sim emits (read off live.ts)', () => {
    const kinds = emittedKinds();
    expect(kinds.length).toBeGreaterThan(50);
    const missing = kinds.filter((k) => linesFor(k).length === 0);
    expect(missing, `kinds with no lines: ${missing.join(', ')}`).toEqual([]);
    // And every kind has a sample here, so its every detail is said below.
    const sampled = new Set(SAMPLES.map((e) => e.kind));
    expect(kinds.filter((k) => !sampled.has(k))).toEqual([]);
  });

  it('give every moment at least three lines, all different', () => {
    for (const [key, lines] of Object.entries(LINES)) {
      expect(lines.length, key).toBeGreaterThanOrEqual(3);
      expect(new Set(lines).size, key).toBe(lines.length);
    }
  });

  it('say every sampled moment in their own words, never the sim\'s text', () => {
    const score = { home: 18, away: 12 };
    for (const e of SAMPLES) {
      const c = new Commentator(7, { home: 'Shellharbour Scorpions', away: 'Zone Test FC' });
      const key = lineKey(e, false, score);
      expect(LINES[key], `${e.kind}:${e.detail ?? ''} → ${key}`).toBeDefined();
      const line = c.line(e, score);
      expect(line, `${e.kind}:${e.detail ?? ''}`).not.toBe(e.text);
      expect(line.length).toBeGreaterThan(0);
    }
  });

  it('use the words the pop-ups and the Guide use', () => {
    const all = Object.values(LINES).flat().join(' ');
    for (const w of ['Six again', 'tap and go', '40/20', 'sin bin', 'drop-out', 'bomb', 'grubber', 'offload', 'line break', 'golden point', 'bonus try', 'knock-on', 'dummy-half', 'play-the-ball', 'handover', 'interchange']) {
      expect(all.toLowerCase(), w).toContain(w.toLowerCase());
    }
  });

  it('name kicks by type, the captain\'s call, a bonus try and a kick at goal good or missed', () => {
    const c = new Commentator(3, { home: 'Home Side', away: 'Away Side' });
    expect(lineKey(ev('kick', { detail: 'bomb' }), false)).toBe('kick:bomb');
    expect(lineKey(ev('kick', { detail: 'mystery' }), false)).toBe('kick:long');
    expect(lineKey(ev('penalty-choice', { detail: 'touch' }), false)).toBe('penalty-choice:touch');
    expect(lineKey(ev('dart', { detail: 'tired-marker' }), false)).toBe('dart:tired-marker');
    expect(LINES['dart:tired-marker']!.every(l => /tired marker/i.test(l))).toBe(true);
    expect(lineKey(ev('try', { detail: 'bonus' }), false)).toBe('try:bonus');
    expect(lineKey(ev('conversion', { detail: 'missed' }), false)).toBe('conversion:missed');
    expect(LINES['try:bonus']!.every((l) => /zone|bonus|five/i.test(l))).toBe(true);
    expect(c.line(ev('coach-call', { detail: 'shift-left' }))).toMatch(/shift left/i);
    expect(c.line(ev('plan', { detail: 'kick-chase/compressed' }))).toContain('Kick-chase / Compressed');
  });

  it('tell a kick that is caught from a loose ball scooped up', () => {
    const c = new Commentator(5, { home: 'Home Side', away: 'Away Side' });
    c.line(ev('kick', { tick: 10, detail: 'bomb' }));
    // A chaser blowing hard under the ball does not bring the kick down.
    c.line(ev('blown', { tick: 11 }));
    expect(LINES['set-start:caught']).toContain(templateOf(c.line(ev('set-start', { tick: 12 })), 'set-start:caught'));
    expect(LINES['set-start:gathered']).toContain(templateOf(c.line(ev('set-start', { tick: 40 })), 'set-start:gathered'));
  });

  it('read a kick that came to ground and was picked up as a scoop, not a catch', () => {
    const c = new Commentator(5, { home: 'Home Side', away: 'Away Side' });
    c.line(ev('kick', { tick: 10, detail: 'long' }));
    // The kick's own tick, and a ball up in the air or in a man's hands, do not bring it down.
    c.ball({ lift: 0, holder: null }, 10);
    c.ball({ lift: 6, holder: null }, 30);
    c.ball({ lift: 0, holder: { side: 'away', slot: 1 } }, 40);
    expect(LINES['set-start:caught']).toContain(templateOf(c.line(ev('set-start', { tick: 41 })), 'set-start:caught'));
    // Down to the ground on its last tick and caught the tick after: still a catch.
    c.line(ev('kick', { tick: 50, detail: 'bomb' }));
    c.ball({ lift: 0, holder: null }, 60);
    c.ball({ lift: 1, holder: { side: 'home', slot: 2 } }, 61);
    expect(LINES['set-start:caught']).toContain(templateOf(c.line(ev('set-start', { tick: 61 })), 'set-start:caught'));
    // It lands with nobody under it and bounces (on the ground two ticks running): whoever picks it up scoops it.
    c.line(ev('kick', { tick: 70, detail: 'long' }));
    c.ball({ lift: 3, holder: null }, 75);
    c.ball({ lift: 0, holder: null }, 80);
    c.ball({ lift: 0, holder: null }, 81);
    c.ball({ lift: 0.6, holder: null }, 82);
    expect(LINES['set-start:gathered']).toContain(templateOf(c.line(ev('set-start', { tick: 99 })), 'set-start:gathered'));
  });

  it('score the whistles from the snapshot: who leads, level, golden point', () => {
    expect(lineKey(ev('half-time'), false, { home: 6, away: 4 })).toBe('half-time:lead');
    expect(lineKey(ev('half-time'), false, { home: 4, away: 4 })).toBe('half-time:level');
    expect(lineKey(ev('full-time'), false, { home: 4, away: 10 })).toBe('full-time:win');
    expect(lineKey(ev('full-time'), false, { home: 10, away: 10 })).toBe('full-time:draw');
    const c = new Commentator(9, { home: 'Shellharbour Scorpions', away: 'Zone Test FC' });
    expect(c.line(nobody('full-time'), { home: 4, away: 10 })).toMatch(/Zone Test FC.*10–4/);
  });
});

/** Which of a moment's templates a line came from (by filling each the same way). */
function templateOf(line: string, key: string): string {
  return LINES[key]!.find((t) => fillLine(t, { player: 'Jarrah Kavanagh', team: 'Side', other: 'Side' }) === line) ?? `(no ${key} template gives "${line}")`;
}

describe('the voice is seeded, never rolled', () => {
  /** A whole match through a Commentator as LivePlayback drives it: each tick's events, then its ball. */
  const play = (seed: number): { lines: string[]; kinds: Set<string>; pickups: { text: string; line: string; player: string }[] } => {
    const sim = new LiveSim(sideSheet('H', { rating: 62 }), sideSheet('A', { rating: 58 }), seed);
    const c = new Commentator(seed, { home: 'Launceston Larrikins', away: 'Shellharbour Scorpions' });
    const lines: string[] = [];
    const kinds = new Set<string>();
    const pickups: { text: string; line: string; player: string }[] = [];
    while (!sim.finished && sim.tick < 100_000) {
      sim.step();
      const snap = sim.snapshot();
      for (const e of sim.tickEvents) {
        kinds.add(e.kind);
        // A kind the sim emits always has lines of ours (caught or not).
        expect(LINES[lineKey(e, false, snap.score)] && LINES[lineKey(e, true, snap.score)], `${e.kind}:${e.detail ?? ''}`).toBeDefined();
        const line = c.line(e, snap.score);
        lines.push(line);
        if (e.kind === 'set-start') {
          if (e.text.includes('takes the kick')) expect(e.detail).toBe('caught');
          if (e.text.includes('scoops it up')) expect(e.detail).toBe('gathered');
          pickups.push({ text: e.text, line, player: e.player ?? '' });
        }
      }
      c.ball(snap.ball, snap.tick);
    }
    return { lines, kinds, pickups };
  };

  it('says a catch where the sim has the kick taken and a scoop where it has the ball scooped up', () => {
    const said = (key: string, p: { line: string; player: string }): boolean => LINES[key]!.some((t) => fillLine(t, { player: p.player }) === p.line);
    let caught = 0;
    let scooped = 0;
    for (const seed of [22, 26, 34, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49]) {
      for (const p of play(seed).pickups) {
        if (p.text.includes('takes the kick')) {
          caught++;
          expect(said('set-start:caught', p), `${p.text} → ${p.line}`).toBe(true);
        } else if (p.text.includes('scoops it up')) {
          scooped++;
          expect(said('set-start:gathered', p), `${p.text} → ${p.line}`).toBe(true);
        }
      }
    }
    expect(caught).toBeGreaterThan(5);
    expect(scooped).toBeGreaterThan(5);
  }, 30_000);

  it('reads a match the same way twice with the same seed, and differently with another', () => {
    const a = play(11);
    expect(a.lines.length).toBeGreaterThan(100);
    expect(play(11).lines).toEqual(a.lines);
    expect(play(12).lines).not.toEqual(a.lines);
  }, 30_000);

  it('hashes the seed, the tick and the moment: no state but what it heard', () => {
    expect(variantIndex(3, 42, 'tackle', 100, 0)).toBe(variantIndex(3, 42, 'tackle', 100, 0));
    const spread = new Set(Array.from({ length: 60 }, (_, t) => variantIndex(4, 42, 'tackle', t, 0)));
    expect(spread.size).toBe(4);
    // The whistles hash the seed alone: a skipped match ends on the line a played one would.
    expect(variantIndex(3, 42, 'full-time:win', 100, 0)).toBe(variantIndex(3, 42, 'full-time:win', 9999, 3));
  });

  it('never says the same line twice running for a moment', () => {
    const c = new Commentator(1, { home: 'Home Side', away: 'Away Side' });
    let prev = '';
    for (let t = 0; t < 200; t++) {
      const line = c.line(ev('tackle', { tick: t }));
      expect(line).not.toBe(prev);
      prev = line;
    }
  });

  it('ends a match skipped in the Worker on the line it would have ended on', () => {
    const score: Record<Side, number> = { home: 22, away: 16 };
    const played = new Commentator(77, { home: 'Home Side', away: 'Away Side' });
    const skipped = new Commentator(77, { home: 'Home Side', away: 'Away Side' });
    expect(skipped.fullTime(score, false)).toBe(played.line(nobody('full-time', { tick: 12345 }), score));
    expect(skipped.fullTime({ home: 5, away: 4 }, true)).toBe(
      new Commentator(77, { home: 'Home Side', away: 'Away Side' }).line(nobody('full-time', { detail: 'golden-point' }), { home: 5, away: 4 }),
    );
  });
});

describe('the ticker at 844×390', () => {
  // The longest names the game makes: a generated player, a club named to the ladder's
  // limit (a longer one has its last word, or the ticker's ellipsis), the longest call and plan.
  const longest = (xs: readonly string[]): string => xs.reduce((a, b) => (b.length > a.length ? b : a), '');
  const player = `${longest(FIRST_NAMES)} ${longest(SURNAMES)}`;
  const club = 'W'.repeat(LADDER_NAME_MAX);
  const call = longest(Object.values(CALL_LABEL)).toLowerCase();
  const presets = Object.values(PRESET_LABEL);
  const plan = `${longest(presets)} / ${longest(presets)}`;

  it('holds every line, filled with the longest names', () => {
    const play = longest(PLAY_LIST.map((p) => playShortTitle(p)));
    const fill = { player, from: longest(SURNAMES), to: longest(SURNAMES), gain: '-100', team: club, other: club, leader: club, winner: club, hi: 48, lo: 44, margin: 4, call, plan, play, n: 'three', m: 'three' };
    const over = Object.entries(LINES)
      .flatMap(([key, lines]) => lines.map((l) => [key, fillLine(l, fill)!] as const))
      .filter(([, l]) => l.length > TICKER_FIT_CHARS)
      .map(([key, l]) => `${key}: "${l}" (${l.length})`);
    expect(player.length).toBeGreaterThanOrEqual(20);
    expect(over).toEqual([]);
  });

  it('keeps the full player name in every signature line at the rename limit', () => {
    const player = 'Mackenzie Tuilagi-Fonoti';
    expect(player.length).toBe(24);
    for (const key of ['signature-play', 'signature-breakdown', 'signature-success']) {
      for (const template of LINES[key]!) {
        const line = fillLine(template, { player });
        expect(line).toContain(player);
        expect(line!.length, key).toBeLessThanOrEqual(TICKER_FIT_CHARS);
      }
    }
  });

  it('names a club by its last word, as the report does', () => {
    expect(shortName('Shellharbour Scorpions')).toBe('Scorpions');
    expect(shortName('Zone Test FC')).toBe('Zone Test FC');
    expect(shortName('Live Test FC')).toBe('Live Test FC');
  });

  it('a long typed club whose last word is too short to stand alone uses an earlier word (#433)', () => {
    expect(shortName('Murwillumbah Mountain Go')).toBe('Mountain');
    expect(shortName('Go')).toBe('Go');
    const player = 'Mackenzie Tuilagi-Fonoti';
    expect([...player].length).toBe(24);
    const team = shortName('Murwillumbah Mountain Go');
    const line = fillLine('TRY! {player} scores for {team}.', { player, team });
    expect(line).toBe('TRY! Mackenzie Tuilagi-Fonoti scores for Mountain.');
    expect(line!.length).toBeLessThanOrEqual(TICKER_FIT_CHARS);
  });
});

describe('the report summary', () => {
  const t = (teamId: string, player: string, detail?: string): MatchEvent => ({ t: 5, kind: 'try', teamId, player, ...(detail ? { detail } : {}) });
  const result = (homeScore: number, awayScore: number, events: MatchEvent[]): MatchResult => ({
    homeScore,
    awayScore,
    events: [...events, { t: 18, kind: 'full-time', teamId: 'H' }],
    stats: { possession: [50, 50], tackles: [0, 0], errors: [0, 0], tries: [0, 0] },
    weather: 'clear',
    momentumTimeline: [],
    injuries: [],
  });
  const H = { id: 'H', name: 'Launceston Larrikins' };
  const A = { id: 'A', name: 'Zone Test FC' };

  it('leads with the final whistle, then the tries', () => {
    const r = result(8, 13, [t('A', 'Jett Iliffe'), t('A', 'Jett Iliffe', 'bonus'), t('H', 'Kade Mbyerson'), t('H', 'Kobi Lomax')]);
    const [whistle, story] = summaryLines(r, H, A);
    expect(LINES['full-time:win']!.map((l) => fillLine(l, { winner: 'Zone Test FC', hi: 13, lo: 8 }))).toContain(whistle);
    expect(story).toMatch(/Jett Iliffe/);
    expect(story).toMatch(/two|2/i);
    expect(summaryLines(r, H, A)).toEqual([whistle, story]);
  });

  it('tells a draw, tries apiece, a tryless match and golden point', () => {
    const draw = summaryLines(result(4, 4, [t('H', 'A One'), t('A', 'B Two')]), H, A);
    expect(LINES['full-time:draw']!.map((l) => fillLine(l, { hi: 4, lo: 4 }))).toContain(draw[0]);
    expect(LINES['story:even']!.map((l) => fillLine(l, { n: 'one' }))).toContain(draw[1]);
    const none = summaryLines(result(2, 0, []), H, A);
    expect(LINES['story:none']).toContain(none[1]);
    const gp = result(5, 4, [t('H', 'A One'), t('A', 'B Two')]);
    gp.events[gp.events.length - 1] = { t: 20, kind: 'full-time', teamId: 'H', detail: 'golden-point' };
    expect(LINES['full-time:golden-point']!.map((l) => fillLine(l, { winner: 'Larrikins', hi: 5, lo: 4 }))).toContain(summaryLines(gp, H, A)[0]);
  });
});

describe('counter commentary (#468)', () => {
  const sheets = (attack = 'grind' as import('../../../src/match/league/presets').AttackPreset,
    defence = 'slide' as import('../../../src/match/league/presets').DefencePreset) => ({
    home: sideSheet('H', { rating: 60, tactics: { attack } }),
    away: sideSheet('A', { rating: 60, tactics: { defence } }),
  });
  const counterLines = new Set(Object.entries(LINES).filter(([k]) => k.startsWith('counter:')).flatMap(([, ls]) => [...ls]));

  it.each([
    ['grind', 'slide', 'offload', 'home', 'tight'],
    ['grind', 'compressed', 'tackle', 'away', 'compressed'],
    ['expansive', 'slide', 'tackle', 'away', 'slide'],
    ['kick-chase', 'rush', 'kick', 'home', 'kick-chase'],
    ['expansive', 'compressed', 'break-tackle', 'home', 'expansive'],
    ['all-out', 'rush', 'big-hit', 'away', 'rush'],
    ['all-out', 'slide', 'break-tackle', 'home', 'all-out'],
  ] as const)('reads %s v %s from an existing %s', (attack, defence, kind, side, key) => {
    const c = new Commentator(9, { home: 'H', away: 'A' }, sheets(attack, defence));
    expect(LINES[`counter:${key}`]).toContain(c.line(ev(kind, { side }), undefined, 0));
  });

  it('uses match clock, credits each side separately, and never repeats a variant consecutively', () => {
    const s = sheets('expansive', 'compressed');
    s.home.tactics = { attack: 'expansive', defence: 'compressed' };
    s.away.tactics = { attack: 'expansive', defence: 'compressed' };
    const c = new Commentator(7, { home: 'H', away: 'A' }, s);
    let previous = '';
    for (let minute = 0; minute <= 12; minute += 3) {
      const line = c.line(ev('break-tackle', { tick: minute + 1 }), undefined, minute);
      expect(counterLines.has(line)).toBe(true);
      expect(line).not.toBe(previous);
      previous = line;
      // Same clock even after many simulation ticks; then just before cooldown.
      expect(counterLines.has(c.line(ev('break-tackle', { tick: 100_000 + minute }), undefined, minute))).toBe(false);
      expect(counterLines.has(c.line(ev('break-tackle'), undefined, minute + 2))).toBe(false);
      expect(counterLines.has(c.line(ev('break-tackle', { side: 'away' }), undefined, minute))).toBe(true);
    }
  });

  it('reads the ball location: wide Slide defence and a Compressed middle', () => {
    const slide = new Commentator(1, { home: 'H', away: 'A' }, sheets('expansive', 'slide'));
    expect(counterLines.has(slide.line(ev('tackle', { side: 'away' }), undefined, 0, 34))).toBe(false);
    expect(counterLines.has(slide.line(ev('tackle', { side: 'away' }), undefined, 0, 5))).toBe(true);
    const compressed = new Commentator(1, { home: 'H', away: 'A' }, sheets('grind', 'compressed'));
    expect(counterLines.has(compressed.line(ev('tackle', { side: 'away' }), undefined, 0, 5))).toBe(false);
    expect(counterLines.has(compressed.line(ev('tackle', { side: 'away' }), undefined, 0, 34))).toBe(true);
  });

  it('tracks plan events, ignores absent clocks, and leaves neutral moments alone', () => {
    const c = new Commentator(1, { home: 'H', away: 'A' }, sheets('balanced'));
    expect(counterLines.has(c.line(ev('offload'), undefined, 0))).toBe(false);
    c.line(ev('plan', { detail: 'grind/slide' }), undefined, 1);
    expect(counterLines.has(c.line(ev('offload')))).toBe(false);
    expect(counterLines.has(c.line(ev('offload'), undefined, 1))).toBe(true);
    c.line(ev('plan', { side: 'away', detail: 'balanced/compressed' }), undefined, 2);
    expect(counterLines.has(c.line(ev('offload'), undefined, 4))).toBe(false);
    expect(counterLines.has(c.line(ev('tackle', { side: 'away' }), undefined, 4))).toBe(true);
  });

  it('replays deterministically and rate-limits both sides over six headless matches', () => {
    let total = 0;
    for (const seed of [1, 2, 3]) for (const defence of ['slide', 'compressed'] as const) {
      const s = sheets('grind', defence);
      s.away.tactics = { attack: 'expansive', defence };
      const sim = new LiveSim(s.home, s.away, seed);
      const a = new Commentator(seed, { home: 'H', away: 'A' }, s);
      const b = new Commentator(seed, { home: 'H', away: 'A' }, s);
      const last: Record<Side, number> = { home: -Infinity, away: -Infinity };
      let count = 0;
      while (!sim.finished && sim.tick < 100_000) {
        sim.step();
        const frame = sim.snapshot();
        for (const e of sim.tickEvents) {
          const minute = frame.clock!.minute;
          const line = a.line(e, frame.score, minute, frame.ball.y);
          expect(b.line(e, frame.score, minute, frame.ball.y)).toBe(line);
          if (counterLines.has(line)) {
            expect(minute - last[e.side!]).toBeGreaterThanOrEqual(3);
            last[e.side!] = minute;
            count++;
          }
        }
      }
      expect(sim.finished).toBe(true);
      expect(count).toBeGreaterThan(0);
      total += count;
    }
    expect(total).toBeGreaterThanOrEqual(6);
  }, 30_000);
});
