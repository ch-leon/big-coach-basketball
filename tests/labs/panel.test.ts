import { expect, it } from 'vitest';
import { EXPERIMENTS } from '../../src/labs/experiments';
import { labsPanelModel, overridesModel, playtestModel } from '../../src/labs/panel';
it('lists every experiment with its effect and when it applies', () => {
  const model = labsPanelModel(() => true);
  expect(model.map((row) => row.id)).toEqual(EXPERIMENTS.map((e) => e.id));
  for (const row of model) expect(row).toMatchObject({ on: true, label: expect.stringMatching(/\S/), note: expect.stringMatching(/\S/), smallPrint: expect.stringMatching(/\S/) });
});
it('describes the screen override honestly: browser-local, and real changes stay', () => {
  const [row] = overridesModel(() => false);
  expect(row).toMatchObject({ id: 'open-screens', label: 'Open every Club screen', on: false });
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
