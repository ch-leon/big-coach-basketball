import { describe, expect, it, vi } from 'vitest';
import { bus } from '../../src/core/events';
import { buildNewGameState, getState, loadState } from '../../src/core/state';
import { grantGear } from '../../src/systems/gear';
import { closeModal } from '../../src/ui/dom';
import { initMinorPremiershipCelebration, revealSeasonMoment } from '../../src/ui/seasonCelebration';
import { stubDocument, StubNode } from './stubDom';

describe('season honour reveals', () => {
  it('celebrates with the selected captain and displays only the booked reward', () => {
    stubDocument();
    const off = initMinorPremiershipCelebration();
    try {
      const game = buildNewGameState('The Harbour', 2245);
      const id = game.lineup.starters.find(Boolean)!;
      const captain = game.squad.find(player => player.id === id)!;
      game.lineup.captain = id;
      const booked = grantGear(game, 'goldLaces', 'minorPremiership').state;
      loadState(booked);
      const show = (unlockedLaces: boolean) => {
        bus.emit('season:minorPremier', {
          season: getState().season, league: 'Local League',
          leader: { clubId: game.clubId, played: 14, wins: 12, losses: 1, draws: 1, pointsFor: 260, pointsAgainst: 210, points: 25 },
          unlockedLaces,
        });
        return (document.body as unknown as StubNode).querySelector('[data-minor-premiership]')!;
      };

      const first = show(true);
      expect(first.querySelector('[data-honour-art="shield"]')).not.toBeNull();
      expect(first.querySelector('[data-honour-captain]')?.getAttribute('data-honour-captain')).toBe(id);
      expect(first.words()).toContain(captain.name);
      expect(first.querySelector('[data-minor-reward]')?.words()).toContain('Gold Laces unlocked');
      first.children.find(node => node.textContent === 'Back to club')!.click();
      expect(first.isConnected).toBe(false);

      loadState(structuredClone(getState()));
      expect((document.body as unknown as StubNode).querySelector('[data-minor-premiership]')).toBeNull();
      loadState({ ...getState(), season: booked.season + 1 });
      expect(show(false).querySelector('[data-minor-reward]')).toBeNull();
      expect(getState().clubLoop.gear.owned.filter(item => item.gearId === 'goldLaces')).toHaveLength(1);
    } finally {
      off();
      closeModal();
      vi.unstubAllGlobals();
    }
  });

  it('leaves a still in reduced motion and avoids replaying the same receipt', () => {
    stubDocument();
    const preferences = vi.fn(() => ({ matches: true }));
    vi.stubGlobal('matchMedia', preferences);
    try {
      const receipt = document.createElement('section');
      revealSeasonMoment(receipt);
      expect(receipt.classList.contains('nrl-season-reveal')).toBe(false);
      expect(receipt.hasAttribute('data-season-revealed')).toBe(true);
      preferences.mockReturnValue({ matches: false });
      revealSeasonMoment(receipt);
      expect(receipt.classList.contains('nrl-season-reveal')).toBe(false);
      expect(preferences).toHaveBeenCalledTimes(1);
    } finally { vi.unstubAllGlobals(); }
  });
});
