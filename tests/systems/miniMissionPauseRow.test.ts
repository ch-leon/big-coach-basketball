import { beforeEach, describe, expect, it, vi } from 'vitest';
import { migrateState } from '../../src/core/save';
import { slotKey } from '../../src/core/storageKeys';
import { getState } from '../../src/core/state';
import { setCareerNamespace } from '../../src/core/storage/local';
import { miniMissionFixtureKey } from '../../src/data/miniMissions';
import { regularMiniMissionGames } from '../../src/systems/miniMissions/facts';
import { active, drawCurfew, startCurfew } from '../helpers/miniMissionCurfew';
import { playSlot } from '../helpers/clubLoopCareer';
import { reload } from '../helpers/miniMissionMentoring';
import { bytes, clone, installCupTestHooks } from '../helpers/openCupCareer';

// Lose the kick-off sheet: the League game is played, but no mission match is accepted.
const lost = vi.hoisted(() => ({ sheet: false }));
vi.mock('../../src/systems/miniMissions/facts', async original => {
  const facts = await original<typeof import('../../src/systems/miniMissions/facts')>();
  return { ...facts, miniMissionKickoff: (...args: Parameters<typeof facts.miniMissionKickoff>) =>
    lost.sheet ? undefined : facts.miniMissionKickoff(...args) };
});

installCupTestHooks();
beforeEach(() => { setCareerNamespace(null); lost.sheet = false; });

describe('A League week with no accepted match (#1535)', () => {
  it('pauses Earn the jumper back on the played game and keeps saving', async () => {
    await drawCurfew('hothead');
    startCurfew();
    const before = getState();
    const game = regularMiniMissionGames(before).find(f => f.slot === before.week)!;
    expect(game.status).toBe('scheduled');
    lost.sheet = true;
    playSlot();
    lost.sheet = false;
    const saved = reload();
    const played = regularMiniMissionGames(saved).find(f => f.id === game.id)!;
    expect(played).toMatchObject({status:'completed'});
    expect(played.result?.decider).not.toBe('forfeit');
    expect(saved.week).toBe(before.week + 1);
    const slot = before.competitions!.calendar!.elapsedIntervals + 1;
    expect(saved.miniMissions.active).toMatchObject({won:0,used:0,log:[{slot,proof:'pause',
      key:miniMissionFixtureKey(active().terms.runKey,game.competitionId,game.id)}]});
    expect(migrateState(clone(saved)).ok).toBe(true);
    // The next week settles and saves on top of the paused one.
    playSlot();
    const next = reload();
    expect(next.week).toBe(before.week + 2);
    expect(next.miniMissions.active?.log ?? next.miniMissions.results[0].log).toHaveLength(2);
    expect(bytes.get(slotKey(1))).toBeTruthy();
  });
});
