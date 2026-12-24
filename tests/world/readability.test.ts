import { describe, it, expect } from 'vitest';
import { surname } from '../../src/world/readability';

describe('names on screen', () => {
  it('takes the surname', () => {
    expect(surname('Jarrah Kavanagh')).toBe('Kavanagh');
    expect(surname('  Koro ')).toBe('Koro');
    expect(surname('')).toBe('');
  });
});
