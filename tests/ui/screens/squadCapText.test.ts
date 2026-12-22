// tests/ui/screens/squadCapText.test.ts — Squad's summary names wages the way Finance does (#1647):
// they sit on the salary cap, not the cash, so no "/wk" bill.
import { describe, expect, it } from 'vitest';
import { squadCapText } from '../../../src/ui/screens/squad';

describe('squadCapText', () => {
  it('reads as cap used against the cap, with no weekly bill', () => {
    expect(squadCapText(1_250_000, 2_000_000)).toBe('cap used $1,250,000 of $2,000,000');
    expect(squadCapText(0, 2_000_000)).not.toMatch(/\/wk|wages/);
  });
});
