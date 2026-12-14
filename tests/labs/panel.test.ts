import { expect, it } from 'vitest';
import { fieldSelectionModel, labsPanelModel, overridesModel, playtestModel } from '../../src/labs/panel';
it('describes every switch, its effect and when it applies', () => {
  expect(labsPanelModel(() => false)).toEqual([{
    id: 'match-controls', label: 'Match controls',
    note: 'Retro Bowl style: swipe to pass, step and kick on your own sets. Results count.',
    on: false, smallPrint: 'Changes take effect at the next match.',
  }, {
    id: 'card-week', label: 'Card week',
    note: 'New League careers can tick "Card week (test)": pick one card from three after each League match. Existing careers are unaffected.',
    on: false, smallPrint: 'Shows the option when you start a new League career. A card-week career keeps its cards if you switch this off.',
  }, {
    id: 'handbags', label: 'Handbags',
    note: 'Rare on-field scuffles. Drag to move, swing or brace until the whistle. Both players serve a sin bin.',
    on: false, smallPrint: 'Changes take effect at the next match.',
  }]);
  expect(labsPanelModel((id) => id === 'match-controls')[0]!.on).toBe(true);
});
it('describes the screen override honestly: browser-local, and real changes stay', () => {
  const [row] = overridesModel(() => false);
  expect(row).toMatchObject({ id: 'open-screens', label: 'Open every Office screen', on: false });
  expect(row!.note).toMatch(/never saved/);
  expect(row!.smallPrint).toMatch(/stays in your career/);
});
it('offers the old resolution as a browser-local fallback that needs a reload (#627)', () => {
  const row = overridesModel((id) => id === 'css-pixels')[1];
  expect(row).toMatchObject({ id: 'css-pixels', label: 'Render at the old resolution', on: true });
  expect(row!.note).toMatch(/never saved/);
  expect(row!.smallPrint).toMatch(/Reload/);
});
it('offers one playtest action at a time, with the reason it must wait', () => {
  expect(playtestModel(false, null)).toMatchObject({ action: 'enter', label: 'Set up playtest career', wait: null });
  expect(playtestModel(true, 'Finish the match first, then come back here.')).toMatchObject({ action: 'return', label: 'Return to my career', wait: 'Finish the match first, then come back here.' });
});

it('offers the default 60m field and the two other lengths with explicit reload wording', () => {
  expect(fieldSelectionModel()).toMatchObject({
    selected: 60, label: 'Field length', applyLabel: 'Apply', wait: null,
    options: [{ value: 100, label: '100m' }, { value: 80, label: '80m' }, { value: 60, label: '60m (default)' }],
  });
  expect(fieldSelectionModel().note).toMatch(/browser only/);
  expect(fieldSelectionModel().smallPrint).toMatch(/reloads between matches/);
});
it('says the lines scale on every length (no 40/20 limit any more) and the current reason applying must wait', () => {
  const wait = 'A match is waiting to resume. Play it out first.';
  expect(fieldSelectionModel(80, wait)).toMatchObject({ selected: 80, wait });
  for (const length of [100, 80, 60] as const) {
    expect(fieldSelectionModel(length).smallPrint).not.toMatch(/40\/20 is off/);
    expect(fieldSelectionModel(length).smallPrint).toMatch(/marked lines \(and the 40\/20\) scale with the field/);
  }
});
