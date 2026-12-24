// tests/match/hoops/events.test.ts — the basketball weekly event cards (#38): their shape,
// their sizes against the club game's own cards, their words, and who deals them.
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { STORY_CARDS, WEEKLY_CARDS, type EventCardDef, type EventChoice, type EventEffect } from '../../../src/data/events';
import { HOOPS_EVENT_CARDS } from '../../../src/match/hoops/words/events';
import { moduleSpecifiers } from '../../qa/moduleSpecifiers';

/** Every effect in a choice, with the ones inside a chance or a modifier. */
const flat = (effects: readonly EventEffect[]): EventEffect[] => effects.flatMap((e) =>
  e.kind === 'chance' ? [e, ...flat(e.hit)] : e.kind === 'modifier' ? [e, ...flat(e.effects)] : [e]);

/** Every string a player can read on a card or in the news it makes. */
const words = (c: EventCardDef): string[] => [c.title, c.text, ...c.choices.flatMap((ch) => [
  ch.label, ch.outcome,
  ...flat(ch.effects).flatMap((e) => e.kind === 'chance' ? [...e.hitNews, ...(e.missNews ? [e.missNews] : [])] : e.kind === 'modifier' ? [e.label] : []),
])];

/** The sizes on a list of cards, by what they measure. */
function sizes(cards: readonly EventCardDef[]): Map<string, number[]> {
  const out = new Map<string, number[]>();
  const add = (key: string, n: number): void => { out.set(key, [...(out.get(key) ?? []), n]); };
  for (const c of cards) {
    add('weight', c.weight);
    add('cooldown', c.cooldown);
    add('title length', c.title.length);
    add('text length', c.text.length);
    for (const ch of c.choices) {
      add('label length', ch.label.length);
      add('outcome length', ch.outcome.length);
      for (const e of flat(ch.effects)) {
        if (e.kind === 'chance') add('chance', e.p);
        else if (e.kind === 'modifier') add(`${e.trigger} weeks`, e.weeks);
        else if (e.kind === 'suspend') add('suspend', typeof e.weeks === 'number' ? e.weeks : e.weeks[1]);
        else if (e.kind === 'trainingXp') add(`xp ${e.group}`, e.amount);
        else if ('amount' in e) add(e.kind, e.amount);
        else add(e.kind, 0);
      }
    }
  }
  return out;
}

/** What a choice is worth on each currency: a chance counts by its odds, a win or loss as even. */
function worth(ch: EventChoice): Map<string, number> {
  const out = new Map<string, number>();
  const walk = (effects: readonly EventEffect[], times: number): void => {
    for (const e of effects) {
      if (e.kind === 'chance') walk(e.hit, times * e.p);
      else if (e.kind === 'modifier') walk(e.effects, times * e.weeks * (e.trigger === 'weekly' ? 1 : 0.5));
      else {
        const key = e.kind === 'trainingXp' ? `xp ${e.group}` : e.kind;
        const n = e.kind === 'suspend' ? -1 : 'amount' in e ? e.amount : 0;
        out.set(key, (out.get(key) ?? 0) + n * times);
      }
    }
  };
  walk(ch.effects, 1);
  return out;
}

const spends = (ch: EventChoice): number => ch.effects.reduce((t, e) => t + (e.kind === 'money' ? Math.max(0, -e.amount) : 0), 0);

describe('the basketball event cards', () => {
  it('has at least 40, with ids of their own', () => {
    expect(HOOPS_EVENT_CARDS.length).toBeGreaterThanOrEqual(40);
    const ids = HOOPS_EVENT_CARDS.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.filter((id) => !/^hoops[A-Z][A-Za-z]+$/.test(id))).toEqual([]);
    expect(STORY_CARDS.filter((c) => ids.includes(c.id))).toEqual([]);
    expect(new Set(HOOPS_EVENT_CARDS.map((c) => c.title)).size).toBe(ids.length);
  });

  it('offers two or three choices, and an unanswered card never spends the club\'s money', () => {
    for (const c of HOOPS_EVENT_CARDS) {
      expect([2, 3], c.id).toContain(c.choices.length);
      expect(c.choices[c.defaultChoice], c.id).toBeDefined();
      expect(spends(c.choices[c.defaultChoice]!), c.id).toBe(0);
      const cost = Math.max(...c.choices.map(spends));
      if (cost >= 3_000) expect(c.when?.minMoney ?? 0, c.id).toBeGreaterThanOrEqual(cost);
    }
  });

  it('gives every choice something the others do not, so none is always right', () => {
    for (const c of HOOPS_EVENT_CARDS) for (const a of c.choices) for (const b of c.choices) {
      if (a === b) continue;
      const [x, y] = [worth(a), worth(b)];
      const better = [...new Set([...x.keys(), ...y.keys()])].filter((k) => (x.get(k) ?? 0) > (y.get(k) ?? 0));
      expect(better, `${c.id}: "${a.label}" against "${b.label}"`).not.toEqual([]);
    }
  });

  it('stays inside the sizes the club game\'s cards already use', () => {
    const club = sizes(STORY_CARDS);
    for (const c of HOOPS_EVENT_CARDS) for (const [key, values] of sizes([c])) {
      const range = club.get(key);
      expect(range, `${c.id} uses ${key}, which no club card does`).toBeDefined();
      for (const n of values) {
        // A small cost or a gentle nudge is fine; only the far ends are held.
        expect(n, `${c.id}: ${key}`).toBeLessThanOrEqual(Math.max(...range!));
        if (n < 0) expect(n, `${c.id}: ${key}`).toBeGreaterThanOrEqual(Math.min(...range!));
      }
    }
  });

  it('names a player only when the card picks one, and no other placeholder', () => {
    for (const c of HOOPS_EVENT_CARDS) {
      const used = words(c).flatMap((t) => t.match(/\{[^}]*\}/g) ?? []);
      expect(used.filter((p) => p !== '{player}' && p !== '{club}'), c.id).toEqual([]);
      expect(used.includes('{player}'), c.id).toBe(c.subject !== undefined);
      // The club game fills in the text and the news, not a title or a button.
      for (const t of [c.title, ...c.choices.map((ch) => ch.label)]) expect(t, c.id).not.toContain('{');
      const aboutHim = c.choices.some((ch) => flat(ch.effects).some((e) => e.kind === 'playerMorale' || e.kind === 'suspend'));
      if (aboutHim) expect(c.subject, c.id).toBeDefined();
    }
  });

  it('quotes only money that one of its choices moves, and every price it charges', () => {
    for (const c of HOOPS_EVENT_CARDS) {
      const moved = new Set(c.choices.flatMap((ch) => flat(ch.effects)).flatMap((e) => (e.kind === 'money' ? [Math.abs(e.amount)] : [])));
      const quoted = new Set(words(c).flatMap((t) => [...t.matchAll(/\$(\d[\d,]*)/g)].map((m) => Number(m[1]!.replace(/,/g, '')))));
      expect([...quoted].sort(), c.id).toEqual([...moved].sort());
    }
  });

  it('never mentions footy or a bet', () => {
    const footy = /\b(footy|rugby|league side|tr(?:y|ies)|scrums?|tackl\w+|props?|hookers?|wingers?|full-?backs?|half-?backs?|five-eighths?|front-row\w*|dummy|ruck|maul|sin.?bin|on-?side|off-?side|knock-?ons?|offloads?|kick\w*|punt\w*|boots?|goalposts?|golden point|paddock|pitch|oval|sheds?|jumpers?|jerseys?|umpires?)\b/i;
    const betting = /\b(bet|bets|betting|wagers?|gambl\w*|odds|pokies?|casino|jackpot|raffles?|lottery|loot|gacha)\b/i;
    // The older cards too: some still arrive with a mini mission.
    for (const c of [...STORY_CARDS, ...HOOPS_EVENT_CARDS]) for (const t of words(c)) expect(footy.exec(t)?.[0], `${c.id}: ${t}`).toBeUndefined();
    for (const c of HOOPS_EVENT_CARDS) for (const t of words(c)) {
      expect(betting.exec(t)?.[0], `${c.id}: ${t}`).toBeUndefined();
    }
  });
});

describe('switched on', () => {
  const DIR = 'src/match/hoops/words/';
  const files = readdirSync('src', { recursive: true, encoding: 'utf8' }).map((f) => `src/${f.split('\\').join('/')}`).filter((f) => f.endsWith('.ts'));
  const own = files.filter((f) => /\/hoops\/words\/events\w*\.ts$/.test(f));

  it('takes only types from the club game', () => {
    expect(own.length).toBeGreaterThan(1);
    for (const f of own) for (const line of readFileSync(f, 'utf8').split('\n').filter((l) => /\bimport\b.*from/.test(l) && !l.startsWith('//'))) {
      if (!/from '\.\/events\w+'/.test(line)) expect(line, f).toMatch(/^import type .* from '\.\.\/\.\.\/\.\.\/data\/events';$/);
    }
  });

  it('is dealt by the weekly draw, and reaches the game only through the club\'s card list', () => {
    expect(WEEKLY_CARDS).toBe(HOOPS_EVENT_CARDS);
    const users = files.filter((f) => !own.includes(f)).filter((f) =>
      moduleSpecifiers(readFileSync(f, 'utf8')).some((s) => /(?:^|\/)words\/events\w*$/.test(s) || (f.startsWith(DIR) && /^\.\/events\w*$/.test(s))));
    expect(users).toEqual(['src/data/events.ts']);
  });
});
