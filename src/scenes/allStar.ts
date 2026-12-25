// src/scenes/allStar.ts — an All-Star contest our man is in, watched from the club: the contest's own
// scene (match/hoops/allstar/scene.ts) with the men's faces and names, the picks saved as the
// coach makes them, and the way back to the grounds.
import Phaser from 'phaser';
import { appearanceFor } from '../art/prototype/player';
import { bus } from '../core/events';
import { getState, setState } from '../core/state';
import { shirtNumber, shortName } from '../match/club/sheets';
import { STAR_KITS } from '../match/hoops/allstar/kits';
import { AllStarScene, type StarSceneData } from '../match/hoops/allstar/scene';
import { FIRST } from '../match/hoops/allstar/show';
import type { StarEvent } from '../match/hoops/allstar/words';
import type { HoopsPlayerSheet } from '../match/hoops/sheets';
import { labSides } from '../match/hoops/sheets';
import { SoundBooth } from '../match/hoops/sound/booth';
import { dressSides } from '../match/hoops/view/art/look';
import { allStarEntry } from '../systems/allStar';
import { finishAllStar, pickAllStar } from '../systems/allStarCommit';
import { setMatchBack } from '../ui/back';
import { MATCH_ACTIVE_CLASS } from '../ui/updatePrompt';
import { hushMatch, matchSound } from './matchSound';

export type ClubNight = Omit<StarSceneData, 'onLeave' | 'booth'>;

/** The contest he is entered in, where the coach left it; null when there is none to play. */
export function allStarNight(event: StarEvent): ClubNight | null {
  const state = getState();
  const entry = allStarEntry(state, event);
  if (!entry || entry.place !== undefined) return null;
  const { field, seed, picks } = entry;
  const taken = new Set<number>();
  const men = field.map((m): HoopsPlayerSheet => ({
    name: shortName(m.name), num: shirtNumber(m.id, taken), pos: m.position, heightCm: m.heightCm,
    // Only the first four decide anything in a contest.
    stats: { ...m.stats, handling: 60, iq: 60 },
  }));
  // The man who throws the lobs and the five along to watch are nobody in particular.
  const { home: crew, away } = labSides('red72', 'blue72');
  return {
    setup: { seed, field: men, ours: 0 },
    sheets: { crew, field: { ...away, players: [...men, away.players[men.length]!] } },
    names: field.map((m) => ({
      name: shortName(m.name),
      club: m.clubId === state.clubId ? state.clubName : state.league.clubs.find((c) => c.id === m.clubId)?.name ?? '',
    })),
    picks,
    venue: { level: 3, fill: 0.97 },
    lookFor: (man) => {
      const m = field[man.id - FIRST];
      return m ? appearanceFor(m.appearanceKey ?? m.id, m.position) : null;
    },
    muted: () => getState().settings.muted,
    toggleMute: () => {
      const muted = !getState().settings.muted;
      setState({ settings: { ...getState().settings, muted } });
      matchSound().setMuted(muted);
    },
    onPick: (made) => {
      const kept = pickAllStar(made);
      if (!kept) bus.emit('ui:notify', { text: 'That pick could not be saved. Try it again.', kind: 'danger', match: true });
      return kept;
    },
    onResult: () => finishAllStar(event),
  };
}

export class ClubAllStarScene extends AllStarScene {
  override init(data: StarSceneData): void {
    dressSides(STAR_KITS);
    super.init({ ...data, booth: new SoundBooth(matchSound()), onLeave: () => this.leave() });
  }

  private leave(): void {
    this.scene.start('Grounds');
  }

  override create(): void {
    document.body.classList.add(MATCH_ACTIVE_CLASS);
    super.create();
    setMatchBack(() => this.leave());
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      setMatchBack(null);
      hushMatch();
      document.body.classList.remove(MATCH_ACTIVE_CLASS);
    });
  }
}
