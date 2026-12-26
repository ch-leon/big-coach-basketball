// tests/ui/matchHint.test.ts — Mick's one word on making a call (#101): at the first stop of a new coach's
// first match, once in a career, and gone when the match goes on.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createNewGame, getState, loadState, setState } from '../../src/core/state';
import { CALL_HINT, CALL_HINT_TEXT, CallHint } from '../../src/ui/matchHint';
import { sentenceCount } from '../../src/ui/tutorial';
import { coachDocument } from './coachDom';
import type { StubNode } from './stubDom';

vi.mock('../../src/art/coachFace', () => ({ coachFaceDataUrl: () => 'data:image/png;base64,face' }));
let root: StubNode;
const shown = (): StubNode[] => root.querySelectorAll('[data-match-hint]');
beforeEach(() => {
  root = coachDocument();
  createNewGame('Test Club', 1, { coachName: 'Sam Hale' });
  setState({ settings: { ...getState().settings, hintsSeen: [] } });
});
afterEach(() => { vi.unstubAllGlobals(); });

it('shows at the first stop, goes as play does, and never comes back', () => {
  const hint = new CallHint();
  hint.sync(null);
  expect(shown()).toHaveLength(0);
  hint.sync('break');
  hint.sync('break');
  expect(shown()).toHaveLength(1);
  expect(root.textContent).toContain(CALL_HINT_TEXT.break('Sam Hale'));
  expect(getState().settings.hintsSeen).toEqual([CALL_HINT]);
  hint.sync(null);
  expect(shown()).toHaveLength(0);
  hint.sync('run');
  expect(shown()).toHaveLength(0);
  // Nor in another match, after the game was closed.
  loadState(JSON.parse(JSON.stringify(getState())));
  new CallHint().sync('break');
  expect(shown()).toHaveLength(0);
});

it('says nothing on a career from before the hints', () => {
  const { hintsSeen: _none, ...settings } = getState().settings;
  setState({ settings });
  new CallHint().sync('break');
  expect(shown()).toHaveLength(0);
});

it('keeps to two short sentences', () => {
  for (const text of Object.values(CALL_HINT_TEXT)) expect(sentenceCount(text('Coach'))).toBeLessThanOrEqual(2);
});
