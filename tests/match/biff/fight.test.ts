import { test, assert } from 'vitest';
import { appearanceFor } from '../../../src/art/prototype/player';
import { attack, createFight, profile, step, type Fight } from '../../../src/match/biff/fight';

const quick = profile('Half', {...appearanceFor('half'), build:'lean'});
const heavy = profile('Prop', {...appearanceFor('prop'), build:'stocky'});

function bout() {
  const fight = createFight(quick, heavy);
  fight.nextAI = Infinity;
  return fight;
}
function run(fight:Fight, seconds:number) {
  for (let i = 0; i < Math.round(seconds * 60); i++) step(fight, 1 / 60, () => .95);
}

test('a held guard stops a jab, a tug opens the guard for a follow-up', () => {
  const f = bout();
  f.cpu.guard = true;
  assert.ok(attack(f.you, 'jab'));
  run(f, .6);
  assert.equal(f.cpu.balance, 100);
  assert.ok(attack(f.you, 'tug'));
  run(f, .45);
  const afterTug = f.cpu.balance;
  assert.ok(afterTug < 100);
  assert.ok(attack(f.you, 'jab'));
  run(f, .25);
  assert.ok(f.cpu.balance < afterTug);
});

test('a dodge beats a heavy swing but holding back cannot dodge forever', () => {
  const f = bout();
  f.you.move = -1;
  attack(f.cpu, 'heavy');
  run(f, 1);
  assert.equal(f.you.balance, 100);
  attack(f.cpu, 'heavy');
  run(f, .55);
  assert.ok(f.you.balance < 85);
});

test('a missed heavy costs legs and leaves a recovery window', () => {
  const f = bout();
  f.cpu.move = -1;
  attack(f.you, 'heavy');
  run(f, .48);
  assert.equal(f.cpu.balance, 100);
  assert.ok(f.you.stamina < 90);
  assert.equal(attack(f.you, 'jab'), false);
});

test('a tug allows a quick follow-up but cannot chain into another tug', () => {
  const f = bout();
  attack(f.you, 'tug');
  run(f, .52);
  assert.equal(attack(f.you, 'tug'), false);
  assert.ok(attack(f.you, 'jab'));
  run(f, 1.1);
  assert.ok(attack(f.you, 'tug'));
});

test('a late block earns one fast counter, holding guard early does not', () => {
  const f = bout();
  attack(f.cpu, 'heavy');
  run(f, .23);
  f.you.guard = true;
  run(f, .15);
  assert.ok(f.you.counter > .5);
  f.you.guard = false;
  assert.ok(attack(f.you, 'heavy'));
  assert.equal(f.you.counter, 0);
  run(f, .2);
  assert.equal(f.effect!.effect, 'Counter');
  assert.ok(f.cpu.balance < 70);
  const held = bout();
  held.you.guard = true;
  attack(held.cpu, 'heavy');
  run(held, .4);
  assert.equal(held.you.counter, 0);
});

test('a rival anticipates repeated jabs and can be caught by a jersey tug', () => {
  const f = createFight(quick, heavy);
  f.nextAI = 3;
  const advance = (frames:number) => {
    for (let i = 0; i < frames; i++) step(f, 1 / 60, () => .95);
  };
  attack(f.you, 'jab');
  advance(25);
  attack(f.you, 'jab');
  advance(25);
  assert.ok(f.cpu.guard);
  assert.ok(attack(f.you, 'tug'));
  advance(15);
  assert.equal(f.effect!.effect, 'Tug');
  assert.ok(f.you.counter > 0);
});

test('a dodged swing leaves an opening but it expires', () => {
  const f = bout();
  f.you.move = -1;
  attack(f.cpu, 'heavy');
  run(f, .4);
  assert.equal(f.effect!.effect, 'Miss');
  assert.ok(f.you.counter > 0);
  run(f, 1);
  assert.equal(f.you.counter, 0);
});

test('knockdown finishes once and a fresh fight resets', () => {
  const f = bout();
  f.cpu.balance = 5;
  attack(f.you, 'jab');
  run(f, .35);
  assert.equal(f.result, 'win');
  const snapshot = JSON.stringify(f);
  run(f, 4);
  assert.equal(JSON.stringify(f), snapshot);
  assert.equal(bout().cpu.balance, 100);
});

test('time awards the lead, an even whistle is a draw, idle player faces a live rival', () => {
  const f = bout();
  run(f, 11);
  assert.equal(f.result, 'draw');
  const ahead = bout();
  ahead.cpu.balance = 60;
  run(ahead, 11);
  assert.equal(ahead.result, 'win');
  const active = createFight(heavy, quick);
  run(active, 11);
  assert.equal(active.result, 'loss');
  assert.equal(bout().time, 10);
});
