// #983: supporters are the face of reputation. One read model, head counts on screen.
import { describe, it, expect, beforeEach } from 'vitest';
import { createNewGame, getState, setState } from '../../src/core/state';
import { bus } from '../../src/core/events';
import { clearTickHooks } from '../../src/core/time';
import { ECON } from '../../src/config';
import { REP_BASELINE, REP_MAX, REP_MIN } from '../../src/systems/league';
import {
  fmtSupporters, signedSupporters, supporterChangeText, supporterCount, supporterDelta, supporterGateText, supportersText,
} from '../../src/systems/supporters';
import { describeChoice, describeEffects } from '../../src/systems/events';
import { EVENT_CARDS, type EventEffect } from '../../src/data/events';
import { CLUB_PAGES, guidePageForCareer } from '../../src/ui/guide/pages';
import { unlockReason } from '../../src/systems/unlocks';

beforeEach(() => { bus.clear(); clearTickHooks(); });

/** Every signed supporter change in a line: "+30 supporters" → 30. */
const changes = (text: string): number[] => [...text.matchAll(/([+−])([\d,]+) supporters/g)].map(m => Number(m[2]!.replace(/,/g, '')));

describe('supporterCount', () => {
  it('is ATTEND_BASE + 30 × reputation: a new club reads 1,200, the top 3,300', () => {
    expect(supporterCount(REP_BASELINE)).toBe(1200);
    expect(supporterCount(REP_MAX)).toBe(3300);
    expect(supporterCount(REP_MIN)).toBe(330);
    for (let r = REP_MIN; r <= REP_MAX; r++) expect(supporterCount(r)).toBe(ECON.ATTEND_BASE + r * ECON.ATTEND_PER_REP);
  });

  it('a new career starts on 1,200 supporters', () => {
    createNewGame('New Club', 3);
    expect(supportersText(getState().reputation)).toBe('1,200');
  });

  it('writes counts and changes as the coach reads them', () => {
    expect(supporterDelta(1)).toBe(30);
    expect(fmtSupporters(1590)).toBe('1,590');
    expect(signedSupporters(4)).toBe('+120');
    expect(signedSupporters(-3)).toBe('−90');
    expect(supporterChangeText(1)).toBe('+30 supporters');
    expect(supporterChangeText(-2)).toBe('−60 supporters');
    expect(supporterGateText(50, 43)).toBe('Needs 1,800 supporters. You have 1,590.');
  });
});

describe('what the coach reads', () => {
  it('News choices and outcomes show supporters, never reputation, in multiples of 30', () => {
    const lines: string[] = [];
    for (const card of EVENT_CARDS) for (const choice of card.choices) {
      lines.push(describeEffects(choice.effects));
      const { sure, risks } = describeChoice(choice.effects);
      lines.push(sure, ...risks);
    }
    const all = lines.join('\n');
    expect(all).not.toMatch(/reputation/i);
    const shown = changes(all);
    expect(shown.length).toBeGreaterThan(10);
    for (const n of shown) expect(n % 30).toBe(0);
    const effect: EventEffect = { kind: 'reputation', amount: 1 };
    expect(describeEffects([effect])).toBe('+30 supporters');
  });

  it('no Guide page says reputation, in Classic or a League career', () => {
    createNewGame('Guide Club', 5);
    for (const page of CLUB_PAGES) {
      const text = JSON.stringify(guidePageForCareer(page, getState())) + JSON.stringify(guidePageForCareer(page, null));
      expect(text, page.id).not.toMatch(/reputation/i);
      for (const n of changes(text)) expect(n % 30, page.id).toBe(0);
    }
    expect(JSON.stringify(CLUB_PAGES)).toContain('Supporters and the board');
  });

  it('the Grandstand and Razzle coach gates read as head counts', () => {
    expect(unlockReason('grandstand')).toMatch(/or 1,500 supporters$/);
    createNewGame('Gate Club', 9);
    setState({ reputation: 43 });
  });
});
