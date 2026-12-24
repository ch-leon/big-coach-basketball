// src/scenes/clubMatch.ts — a club fixture on the basketball court. The picture is the match's
// own scene (match/hoops/view/hoopsScene.ts), dressed in the two clubs' colours and their
// players' faces; this adds what a club match needs: the coach's panel, his plan changes, the
// resume record, Save and exit, and the result handed back to the club.
import Phaser from 'phaser';
import { bus, type LiveMatchData } from '../core/events';
import { getState, setState, type Fixture } from '../core/state';
import type { TeamSheet } from '../sim/events';
import { luminance } from '../art/match/kit';
import { resolveKits } from '../art/match/kitClash';
import { facilityLevel } from '../systems/economy';
import { matchVenue } from '../systems/homeCourt';
import { appearanceFor } from '../art/prototype/player';
import { installAudioUnlock, type AudioEngine } from '../fx/audio';
import { Runner, TICK_S } from '../match/core/engine';
import { clubEvents, clubFactory, clubResult, matchClock } from '../match/club/match';
import { DEFAULT_TACTICS, type PlanInput, type TeamTactics } from '../match/club/plans';
import { hoopsSides, type HoopsSides } from '../match/club/sheets';
import type { HoopsSnapshot } from '../match/hoops/snapshot';
import { scoutReport } from '../match/hoops/insight/scout';
import { SoundBooth } from '../match/hoops/sound/booth';
import { SoundPlayer } from '../match/hoops/sound/player';
import { dressSides } from '../match/hoops/view/art/look';
import { BannerStrip } from '../match/hoops/view/banners';
import { HoopsScene, type HoopsSceneData } from '../match/hoops/view/hoopsScene';
import type { HoopsLayout } from '../match/hoops/view/layout';
import { colourBoards, Scoreboard } from '../match/hoops/view/scoreboard';
import { ScoutCard } from '../match/hoops/view/scoutCard';
import { aboveTicker, Ticker } from '../match/hoops/view/ticker';
import { Commentary } from '../match/hoops/words/commentary';
import { setMatchBack } from '../ui/back';
import { MATCH_NOT_SAVED_TEXT, MATCH_SAVED_TEXT } from '../ui/hud';
import { CLUB_SPEEDS, MatchPanel, type ClubSpeed } from '../ui/matchPanel';
import { setMatchColours } from '../ui/matchParts';
import { setFullTimeExit } from '../ui/screens/matchReport';
import { MATCH_ACTIVE_CLASS } from '../ui/updatePrompt';

export const CLUB_MATCH_KEY = 'Match';

export interface ClubMatchData {
  fixture: Fixture;
  home: TeamSheet;
  away: TeamSheet;
  live: LiveMatchData;
}

/** The resume record is written this often, seconds of match time. */
const SAVE_EVERY_S = 2;
/** The winners celebrate this long before the full-time card, ms. */
const FULL_TIME_BEAT_MS = 1600;

/** One player for every club match: browsers allow only so many audio contexts. */
let sound: SoundPlayer | null = null;
function matchSound(): SoundPlayer {
  if (!sound) {
    const made = (sound = new SoundPlayer(getState().settings.muted));
    installAudioUnlock(made as unknown as Pick<AudioEngine, 'resume' | 'running' | 'onStalled'> as AudioEngine, window, document);
    document.addEventListener('visibilitychange', () => { if (document.hidden) made.hush(); });
  }
  sound.setMuted(getState().settings.muted);
  void sound.resume();
  return sound;
}

export class ClubMatchScene extends HoopsScene {
  private match!: ClubMatchData;
  private sides!: HoopsSides;
  private runner!: Runner<HoopsSnapshot>;
  private plans: PlanInput[] = [];
  private savedTick = 0;
  private finishedMs: number | null = null;
  private reported = false;
  private skipping = false;
  private parts: { place(l: HoopsLayout): void; destroy(): void }[] = [];
  private board!: Scoreboard;
  private strip!: BannerStrip;
  private words!: Commentary;
  private ticker!: Ticker;
  private panel: MatchPanel | null = null;
  private scout: ScoutCard | null = null;
  private booth!: SoundBooth;

  constructor() {
    super(CLUB_MATCH_KEY);
  }

  override init(data: ClubMatchData | HoopsSceneData): void {
    const match = data as ClubMatchData;
    const { home, away, live } = match;
    this.match = match;
    this.plans = [...(live.plans ?? [])];
    this.finishedMs = null;
    this.reported = false;
    this.skipping = false;
    this.panel = this.scout = null;
    this.parts = [];
    this.sides = hoopsSides(home, away, live.difficultyEdge);
    this.runner = new Runner<HoopsSnapshot>(clubFactory(this.sides, this.plans), live.seed);
    const kits = resolveKits(home, away);
    dressSides({ home: kits.home, away: kits.away });
    const css = (jersey: number): { jersey: string; ink: string } => ({ jersey: `#${jersey.toString(16).padStart(6, '0')}`, ink: luminance(jersey) > 150 ? '#191629' : '#fff' });
    const colours = { home: css(kits.home.jersey), away: css(kits.away.jersey) };
    colourBoards(colours);
    setMatchColours({ homeId: home.clubId, awayId: away.clubId, home: colours.home.jersey, away: colours.away.jersey });
    super.init({
      controller: { runner: this.runner },
      venue: matchVenue(getState(), match.fixture),
      // The face he has on every screen at the club.
      lookFor: (man) => {
        const entry = this.sides.men[man.id]?.entry;
        return entry ? appearanceFor(entry.appearanceKey ?? entry.id ?? entry.name, entry.position) : null;
      },
      onLayout: (l) => this.place(l),
    });
  }

  override create(): void {
    document.body.classList.add(MATCH_ACTIVE_CLASS);
    const { fixture, home, away, live } = this.match;
    this.words = new Commentary(live.seed);
    this.board = new Scoreboard();
    this.strip = new BannerStrip();
    this.ticker = new Ticker();
    this.booth = new SoundBooth(matchSound());
    this.booth.reset();
    this.runner.onStep = () => this.stepped();
    this.runner.setSpeed(CLUB_SPEEDS.includes(live.playbackSpeed as ClubSpeed) ? live.playbackSpeed! : 1);
    this.panel = new MatchPanel(this.tactics(), {
      toggle: () => this.runner.toggle(),
      speed: (s) => { this.runner.setSpeed(s); this.saveProgress(); },
      plan: (t) => this.changePlan(t),
      skip: () => this.skip(),
      saveAndExit: () => this.saveAndExit(),
      mute: () => this.mute(),
    });
    this.parts = [this.board, this.panel, this.ticker];
    if (live.resumeAt) {
      this.skipping = true;
      this.runner.seek(live.resumeAt);
      this.skipping = false;
      const { cur } = this.runner;
      bus.emit('match:resumed', { fixture, events: clubEvents(home, away, this.sides, this.runner.history), t: matchClock(cur), quarter: cur.clock.quarter });
      this.runner.play();
    } else {
      const mine = live.planSide, theirs = mine === 'home' ? 'away' : 'home';
      this.scout = new ScoutCard(this.sides[theirs].name, scoutReport(this.sides[mine], this.sides[theirs], facilityLevel(getState(), 'videoRoom')), () => this.runner.play());
      this.parts.push(this.scout);
    }
    this.savedTick = this.runner.tick;
    super.create();
    setMatchBack(() => this.saveAndExit());
    setFullTimeExit(() => void this.scene.start('Grounds'));
    bus.on('match:save-progress', this.saveProgress);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.teardown());
  }

  private place(l: HoopsLayout): void {
    for (const p of this.parts) p.place(l);
    this.strip.place(aboveTicker(l));
  }

  private tactics(): TeamTactics {
    const { planSide } = this.match.live;
    const mine = this.plans.filter((p) => p.side === planSide);
    return mine[mine.length - 1]?.tactics ?? this.match[planSide].tactics ?? DEFAULT_TACTICS;
  }

  /** After every tick, watched or skipped. */
  private stepped(): void {
    const { cur, tick } = this.runner;
    this.strip.read(cur, !this.skipping);
    this.words.hear(cur, !this.skipping, this.strip.tallied);
    if (!this.skipping && (tick - this.savedTick) * TICK_S >= SAVE_EVERY_S) this.saveProgress();
  }

  override update(time: number, delta: number): void {
    super.update(time, delta);
    const r = this.runner;
    this.booth.frame(r, this.stage, delta / 1000);
    this.board.sync(r.cur);
    this.strip.sync(r.cur);
    this.ticker.sync(this.words.calls, r.speed);
    this.scout?.sync(r);
    this.panel?.sync({
      playing: r.playing, speed: r.speed, muted: getState().settings.muted, tactics: this.tactics(),
      men: r.cur.men.filter((m) => m.side === this.match.live.planSide),
    });
    if (!r.finished || this.reported) return;
    this.finishedMs = (this.finishedMs ?? 0) + delta;
    if (this.finishedMs >= FULL_TIME_BEAT_MS) this.report(false);
  }

  /** The coach changes what his side runs; the match takes it on this tick, and a resumed or skipped one does too. */
  private changePlan(tactics: TeamTactics): void {
    if (this.runner.finished) return;
    const { planSide } = this.match.live;
    const now = this.tactics();
    if (now.offence === tactics.offence && now.defence === tactics.defence) return;
    const { tick } = this.runner;
    const same = this.plans.findIndex((p) => p.side === planSide && p.tick === tick);
    if (same >= 0) this.plans.splice(same, 1);
    this.plans.push({ tick, side: planSide, tactics });
    this.saveProgress();
  }

  private mute(): void {
    const muted = !getState().settings.muted;
    setState({ settings: { ...getState().settings, muted } });
    matchSound().setMuted(muted);
  }

  private skip(): void {
    if (this.reported) return;
    this.skipping = true;
    if (!this.runner.finished) this.runner.skipUntil(() => false);
    this.skipping = false;
    this.report(true);
  }

  private report(skipped: boolean): void {
    if (this.reported) return;
    this.reported = true;
    this.panel?.destroy();
    this.parts = this.parts.filter((p) => p !== this.panel);
    this.panel = null;
    setMatchBack(null);
    const { fixture, home, away, live } = this.match;
    const result = clubResult(home, away, this.sides, { seed: live.seed, ...(live.injuryRate === undefined ? {} : { injuryRate: live.injuryRate }) }, this.runner.history, this.runner.cur);
    bus.emit('match:finished', { fixture, result, ...(skipped ? { skipped: true } : {}) });
  }

  /** Write the resume record. False when it did not land. */
  private readonly saveProgress = (): boolean => {
    if (this.reported) return true;
    this.savedTick = this.runner.tick;
    return this.match.live.onProgress?.(this.runner.tick, this.plans, this.runner.speed as ClubSpeed) ?? false;
  };

  private saveAndExit(): void {
    if (this.reported) return;
    // Leave only once the record is actually stored. A failed write would hold
    // the week with nothing for Advance Week to resume.
    if (!this.saveProgress()) {
      bus.emit('ui:notify', { text: MATCH_NOT_SAVED_TEXT, kind: 'danger', match: true });
      return;
    }
    bus.emit('ui:notify', { text: MATCH_SAVED_TEXT, kind: 'success', match: true });
    bus.emit('match:parked', { tick: this.runner.tick });
    this.scene.start('Grounds');
  }

  private teardown(): void {
    bus.off('match:save-progress', this.saveProgress);
    this.runner.onStep = null;
    setMatchBack(null);
    setFullTimeExit(null);
    sound?.hush();
    for (const p of this.parts) p.destroy();
    this.parts = [];
    this.strip.destroy();
    this.panel = this.scout = null;
    document.body.classList.remove(MATCH_ACTIVE_CLASS);
  }
}
