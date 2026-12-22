import { test, assert } from 'vitest';
import { appearanceFor } from '../../../src/art/prototype/player';
import { attack, createFight, profile, step, type Fight } from '../../../src/match/biff/fight';
import { clinchPose } from '../../../src/match/biff/poses';

const quick = profile('Half', {...appearanceFor('half'), build:'lean'});
const heavy = profile('Prop', {...appearanceFor('prop'), build:'stocky'});

function setup() {
  const f = createFight(quick, heavy);
  f.nextAI = Infinity;
  return f;
}

function ticks(f:Fight, n:number) {
  for (let i = 0; i < n; ++i) step(f, 1 / 60, () => .95);
}

test('both hands stay attached to the opposing shirt through either player’s moves', () => {
  for (const side of [0, 1]) {
    for (const kind of ['jab', 'tug', 'heavy'] as const) {
      const f = setup();
      attack(side ? f.cpu : f.you, kind);
      for (let n = 0; n < 60; n++) {
        ticks(f, 1);
        const pair = clinchPose(f, n / 60);
        for (const i of [0, 1]) {
          const a = pair[i], b = pair[1 - i];
          assert.deepEqual(a.grip, b.collar);
          assert.ok((b.collar.x - b.chest.x) * b.dir >= 10);
          assert.ok(Math.abs(a.grip.y - b.chest.y) < 14);
          assert.ok(Math.hypot(a.grip.x - a.shoulder.x, a.grip.y - a.shoulder.y) < 41);
        }
      }
    }
  }
});

test('the free fist meets the cheek on a clean swing and clears a dodge', () => {
  for (const kind of ['jab', 'heavy'] as const) {
    for (const dodge of [false, true]) {
      const f = setup();
      f.cpu.move = dodge ? -1 : 0;
      attack(f.you, kind);
      while (!f.effect) ticks(f, 1);
      const [a, b] = clinchPose(f, 0);
      const distance = Math.hypot(a.fist.x - b.cheek.x, a.fist.y - b.cheek.y);
      assert.ok(dodge ? distance > 7 : distance < 3);
    }
  }
});

test('pulling on a jersey stretches the fabric and moves the rival with the hand', () => {
  const f = setup();
  const [before, rival] = clinchPose(f, 0);
  attack(f.you, 'tug');
  ticks(f, 14);
  const [pull, pulled] = clinchPose(f, 0);
  assert.ok(pull.grip.x < before.grip.x - 6);
  assert.ok(pulled.chest.x < rival.chest.x - 4);
  assert.ok(pulled.chest.x - pulled.collar.x > rival.chest.x - rival.collar.x);
});
