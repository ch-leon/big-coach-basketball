import { expect, test } from 'vitest';
import { appearanceFor } from '../../../src/art/prototype/player';
import { buzzFor } from '../../../src/match/biff/buzz';
import { attack, createFight, profile, step, type Fight, type Move } from '../../../src/match/biff/fight';

const man = profile('Lock', { ...appearanceFor('lock'), build: 'athletic' });

/** Throw one move and read the buzz it lands with. */
function thrown(by: 'you' | 'cpu', kind: Move, set: (fight: Fight) => void = () => {}) {
  const fight = createFight(man, man);
  fight.nextAI = Infinity;
  set(fight);
  attack(fight[by], kind);
  while (!fight.effect) step(fight, 1 / 60, () => .95);
  return buzzFor(fight);
}

test('hits landed and hits taken feel different, and heavies and counters are the big ones', () => {
  expect(thrown('you', 'jab')).toBe('hit');
  expect(thrown('you', 'tug')).toBe('hit');
  expect(thrown('cpu', 'jab')).toBe('hurt');
  expect(thrown('cpu', 'tug')).toBe('hurt');
  expect(thrown('you', 'heavy')).toBe('bigHit');
  expect(thrown('cpu', 'heavy')).toBe('bigHurt');
  expect(thrown('you', 'jab', (f) => { f.you.counter = .5; })).toBe('bigHit');
  expect(thrown('cpu', 'jab', (f) => { f.cpu.counter = .5; })).toBe('bigHurt');
});

test('a block, a parry and a broken guard buzz as blocks, whoever put the guard up', () => {
  expect(thrown('cpu', 'jab', (f) => { f.you.guard = true; f.you.guardAge = 1; })).toBe('block');
  expect(thrown('cpu', 'jab', (f) => { f.you.guard = true; })).toBe('block');
  expect(thrown('you', 'heavy', (f) => { f.cpu.guard = true; f.cpu.stamina = 5; })).toBe('block');
});

test('the punch that puts either man down is the knockdown', () => {
  expect(thrown('you', 'jab', (f) => { f.cpu.balance = 5; })).toBe('knockdown');
  expect(thrown('cpu', 'heavy', (f) => { f.you.balance = 5; })).toBe('knockdown');
});

test('a miss is quiet, and so is a fight with no impact yet', () => {
  expect(thrown('cpu', 'heavy', (f) => { f.you.move = -1; })).toBeNull();
  expect(buzzFor(createFight(man, man))).toBeNull();
});
