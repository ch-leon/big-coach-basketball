import { oldWeek } from './local';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { __setCommercial } from '../../src/commercial/flags';
import { slotKey } from '../../src/core/storageKeys';
import { playWhen } from '../../src/match/league/plays';
import { LINEUP_SLOTS } from '../../src/systems/lineup';
import { readPrologue, type Decision, type Prologue } from '../../src/prologue/session';
import { RADIO, reapersWeek } from '../../src/prologue/week';
import { showTitleFlow } from '../../src/ui/title';
import { stubLocalStorage } from '../commercial/memStorage';
import { StubNode, stubDocument } from '../ui/stubDom';

function runOf(seed: number, choices: Decision[]): Prologue {
  return { version:1, id:seed.toString(16).padStart(8,'0').padEnd(32,'0'), coachName:'Sam', replay:false, choices };
}

describe('the Reapers on Saturday (#1325)', () => {
  it('builds every possible nine with legal roles, cover, calls and a usable play', () => {
    const outcomes = new Set<string>();
    for (let mask = 0; mask < 32; mask++) {
      const choices = Array.from({length:5}, (_,i) => (mask >> i & 1) as Decision);
      const [radio, recovery, debut, plan, play] = choices;
      for (const seed of [0,1,2,3,4,5,6,7]) {
        const run = runOf(seed,choices);
        const w = reapersWeek(run);
        const {home, away} = w;
        for (const sheet of [home,away]) {
          const starters = sheet.roster!.map(p => p.id);
          expect(sheet.roster!.map(p => p.position)).toEqual(LINEUP_SLOTS);
          expect(sheet.bench).toHaveLength(4);
          expect(new Set([...starters, ...sheet.bench!.map(p => p.id)]).size).toBe(13);
          expect(starters).toContain(sheet.kicker);
          expect(starters).toContain(sheet.captain);
        }
        expect(w.calls).toEqual(expect.arrayContaining(['grubber', 'take-two', 'tap-go', 'forty-twenty']));
        expect(home.plays).toEqual([w.drills[play!]!.play.id]);
        expect(home.tactics?.attack).toBe(plan ? 'grind' : 'expansive');
        expect(playWhen(w.drill.play, { from:'ptb', tackle:2, toLine:35, touchM:20, last:false, kickAway:false })).toBeNull();
        for (const role of w.drill.roles) expect(home.roster![role.slot]!.name).toBe(role.name);
        expect(home.roster![3]!.name).toBe(debut ? 'Hunter Quartermaine' : 'Angus Rewiti');
        expect(w.radio.outcome).toBe(RADIO.choices[radio!]!.outcome);
        expect(w.radio.morale).toBe(radio ? 57 : 50);
        expect(w.radio.reputation).toBe(radio ? 85 : 87);
        expect(w.radio.patience).toBeGreaterThan(0);
        if (radio) outcomes.add('patience ' + w.radio.patience);
        if (recovery) expect(w.passed).toBe(false);
        outcomes.add(w.passed ? 'cleared' : w.rested ? 'rested' : 'out');
        if (w.passed) {
          expect(home.kicker).toBe(w.ken.id);
          expect(home.roster![5]!.startingEnergy).toBe(.74);
          expect(home.roster![5]!.injuryRisk).toBeGreaterThan(w.ken.injuryRisk);
        } else {
          expect(home.roster![5]!.name).toBe('Deakin Penhallow');
          expect(home.kicker).toBe(w.link.id);
          expect(JSON.stringify([home, w.drill, w.matchUp])).not.toContain(w.ken.name);
          expect(JSON.stringify(home)).not.toContain(w.ken.id);
        }
      }
    }
    expect(outcomes).toEqual(new Set(['cleared','rested','out','patience 1','patience 2']));
  });

  it('rebuilds the same match after a reload without applying decisions twice', () => {
    const run = runOf(81,[1,0,0,0,1]);
    const week = reapersWeek(run);
    expect(reapersWeek(JSON.parse(JSON.stringify(run)))).toEqual(week);
    week.home.roster![1]!.name = 'Changed by playback';
    expect(reapersWeek(run).home.roster![1]!.name).toBe('Levi Steplock');
  });
});

describe('Mick keeps the next decision available', () => {
  afterEach(() => { __setCommercial(null); vi.unstubAllGlobals(); });
  it.each([0,1])('can explore then reload every day without writing a career, path %i', async side => {
    __setCommercial(true);
    const storage = stubLocalStorage();
    stubDocument();
    oldWeek(); // Saved before #1321; new runs go to the finals club.
    const faces: (string | null)[][] = [[], []]; // Mick's, over each question and each answer (#1726)
    for (let day = 0; day <= 5; day++) {
      const root = new StubNode('div');
      void showTitleFlow(root as unknown as HTMLElement);
      const click = (id: string) => root.querySelector('[data-nrl-' + id + ']')!.click();
      click('prologue-start');
      await vi.dynamicImportSettled();
      const before = readPrologue();
      for (const tab of ['grounds','squad','playbook']) {
        click('gf-' + tab);
        if (tab === 'playbook') {
          const drill = root.querySelector('[data-nrl-gf-rehearsed]');
          if (day < 5) expect(drill).toBeFalsy();
          else expect(drill?.getAttribute('data-nrl-gf-rehearsed')).toBe(side ? 'block-play' : 'second-man');
        }
        click('gf-return');
        expect(readPrologue()).toEqual(before);
      }
      expect(root.querySelector('[data-nrl-gf-day]')!.getAttribute('data-nrl-gf-day')).toBe(String(day));
      const face = () => root.all().find(n => n.className === 'nrl-coach-face')!.getAttribute('data-mood');
      faces[0]!.push(face());
      if (day < 5) {
        click('gf-choice-' + side);
        faces[1]!.push(face());
        expect(readPrologue()).toMatchObject({ok:true,run:{choices:Array(day+1).fill(side)}});
        expect(root.querySelector('[data-nrl-gf-next]')).toBeTruthy();
        click('back');
      }
    }
    expect(faces[0]).toEqual(['worried','worried','pleased','straight','straight','pleased']);
    const w = reapersWeek((readPrologue() as { run: Prologue }).run);
    const calf = side ? 'straight' : w.passed ? 'pleased' : 'worried';
    expect(faces[1]).toEqual(['straight',calf,side ? 'straight' : 'pleased','straight','straight']);
    expect([1,2,3].some(slot => storage.map.has(slotKey(slot)))).toBe(false);
  });
});
