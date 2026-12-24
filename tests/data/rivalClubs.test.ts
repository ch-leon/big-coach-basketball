// tests/data/rivalClubs.test.ts — the career's rivals are the basketball clubs (#90): every
// saved id has one, under its name and colours, and each league gets a spread of styles.
import { describe, expect, it } from 'vitest';
import { AU_CAREER_PROFILE } from '../../src/content/career/au';
import { dealOpeningPlayers } from '../../src/content/career/openingAllocation';
import { cleanName } from '../../src/data/names';
import { overallRating } from '../../src/data/player';
import { FORMER_RIVALS, RIVAL_CLUB_IDS, rivalClubStyle, styleFit } from '../../src/data/rivalClubs';
import { CLUBS, clubById, clubName } from '../../src/match/hoops/words/clubs';
import { validClubColors } from '../../src/systems/rename';

const rivals = AU_CAREER_PROFILE.clubs;

describe('the career’s rivals', () => {
  it('are the clubs, one each, under the ids a save holds', () => {
    expect(rivals.map((r) => r.id).sort()).toEqual(Object.keys(RIVAL_CLUB_IDS).sort());
    expect(Object.values(RIVAL_CLUB_IDS).sort()).toEqual(CLUBS.map((c) => c.id).sort());
    for (const r of rivals) {
      const club = clubById(RIVAL_CLUB_IDS[r.id]!)!;
      expect(r).toEqual({ id: r.id, name: clubName(club), colors: [club.home.jersey, club.home.trim] });
      // What the club editor and a names file take.
      expect(cleanName(r.name), r.name).toEqual({ ok: true, name: r.name });
      expect(validClubColors(r.colors), r.name).toBe(true);
      expect(rivalClubStyle(r.id)).not.toBeNull();
    }
    expect(rivalClubStyle('player')).toBeNull();
    expect(rivalClubStyle('constructor')).toBeNull();
  });

  it('remember every older name, none of them still in use', () => {
    expect(Object.keys(FORMER_RIVALS).sort()).toEqual(Object.keys(RIVAL_CLUB_IDS).sort());
    const now = new Set(rivals.map((r) => r.name));
    for (const f of Object.values(FORMER_RIVALS)) for (const n of f.names) expect(now.has(n), n).toBe(false);
  });

  it('bring at least four offences and all three defences to each league', () => {
    for (const d of AU_CAREER_PROFILE.divisions) {
      const styles = d.entrants.filter((e) => e.clubId !== 'player').map((e) => rivalClubStyle(e.clubId)!);
      expect(new Set(styles.map((s) => s.offence)).size, d.name).toBeGreaterThanOrEqual(4);
      expect(new Set(styles.map((s) => s.defence)).size, d.name).toBe(3);
    }
  });

  it('open with squads that suit them, and no better for it', () => {
    const suits: number[] = [];
    const ratings: Record<string, number[]> = {};
    for (let seed = 1; seed <= 12; seed++) {
      const deal = dealOpeningPlayers(seed, 'normal').rivals;
      const division = (id: string) => AU_CAREER_PROFILE.divisions.find((d) => d.entrants.some((e) => e.clubId === id))!;
      for (const [id, squad] of Object.entries(deal)) {
        (ratings[id] ??= []).push(squad.reduce((a, p) => a + overallRating(p.profile), 0) / squad.length);
        const style = rivalClubStyle(id)!;
        if (style.offence === 'balanced' && style.defence === 'man') continue;
        // Its own men against the rest of its league's, man for man by position.
        const fit = (men: typeof squad): number => men.reduce((a, p) => a + styleFit(id, p.profile), 0) / men.length;
        const others = division(id).entrants.filter((e) => e.clubId !== id && e.clubId !== 'player').flatMap((e) => deal[e.clubId]!);
        suits.push(fit(squad) - fit(others));
      }
    }
    expect(suits.reduce((a, b) => a + b, 0) / suits.length).toBeGreaterThan(3);
    for (const d of AU_CAREER_PROFILE.divisions) {
      for (const e of d.entrants) {
        if (e.clubId === 'player') continue;
        const mean = ratings[e.clubId]!.reduce((a, b) => a + b, 0) / 12;
        // Half the squad is depth, so it sits below the club's own level, by the same for all.
        expect(mean - e.strength, e.clubId).toBeGreaterThan(-6.5);
        expect(mean - e.strength, e.clubId).toBeLessThan(-0.5);
      }
    }
  });
});
