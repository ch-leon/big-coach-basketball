// The launch demo's only additions to the club (#1321): one line at a time above
// the dock on the grounds, pointing at the real Squad and Matchday screens, and
// the card that ends an attempt. The club, the week and the match are the game's own.
import { bus } from '../../core/events';
import { getState, setState, type GameState } from '../../core/state';
import { weekHeld } from '../../core/time';
import { FINAL_WEEK, FINALS_EVENT, finalsStage, trialOver } from '../../prologue/finalsTrial';
import { nextSeasonFixture } from '../../systems/leagueSeasonView';
import { playerMatchPending } from '../../systems/matchday';
import { activeScreen, button, dialogOpen, el, mount, onDialogChange, onScreenChange } from '../dom';
import { openDecisions } from '../decisions';
import { confirmDialog } from '../parts';
import { whenNoMatch } from '../updatePrompt';

export interface FinalsPrompt { text: string; screen?: 'squad' | 'lineup'; decision?: true }
/** Seen marks, kept with the career's other first-visit hints, so a reload picks up the same line. */
const SEEN = { squad: 'finals-squad', lineup: 'finals-side' } as const;

/** The one line for where the coach is up to, or null once the attempt is over. Pure. */
export function finalsPrompt(state: GameState): FinalsPrompt | null {
  const stage = finalsStage(state);
  if (!stage || stage.at === 'over') return null;
  const fixture = nextSeasonFixture(state, state.clubId);
  const rivalId = fixture && (fixture.homeId === state.clubId ? fixture.awayId : fixture.homeId);
  const rival = state.league.clubs.find(c => c.id === rivalId)?.name ?? 'the other mob';
  if (stage.at === 'final') return { text: `Grand Final. ${rival}. Same drill: pick your side, then PLAY WEEK.`, screen: 'lineup' };
  const seen = state.settings.hintsSeen ?? [];
  if (!seen.includes(SEEN.squad)) return { text: `Semi-final v ${rival}. See who you’ve got in SQUAD.`, screen: 'squad' };
  if (!seen.includes(SEEN.lineup)) return { text: 'Now pick your side in MATCHDAY.', screen: 'lineup' };
  if (state.eventDeck.pending.some(e => e.cardId === FINALS_EVENT))
    return { text: 'Their coach had a go at our captain on breakfast radio. Your call, Coach.', decision: true };
  return { text: 'Happy with that side? Hit PLAY WEEK. You make the calls from the sideline.' };
}

const CSS = `
.gf-guide { position: fixed; z-index: 50; left: 50%; transform: translateX(-50%); display: flex; align-items: center; gap: 10px;
  bottom: calc(var(--nrl-nav-h, 60px) + 12px); max-width: min(560px, calc(100vw - 24px)); padding: 6px 8px 6px 14px; border-radius: 12px;
  background: var(--nrl-panel, #16213a); border: 1px solid var(--nrl-accent, #ff6b1a); color: var(--nrl-text, #fff);
  font-size: 0.8125rem; line-height: 1.3; pointer-events: auto; }
.gf-guide[hidden], .nrl-match-active .gf-guide { display: none; }
.gf-guide .nrl-btn { flex: 0 0 auto; min-height: 44px; }
.gf-guide:not(:has(.nrl-btn)) { padding: 12px 14px; }
`;

let shown = false;

/** Full time on the attempt. The result is already saved; the title has the next step. */
export function openTrialOver(): void {
  const result = trialOver(getState());
  if (!result || weekHeld() || playerMatchPending()) return;
  shown = true;
  const score = `Redcliffe ${result.scored}–${result.conceded} ${result.opponent}`;
  confirmDialog({
    title: result.semi ? 'Knocked out' : result.won ? 'Premiers!' : 'Runners-up',
    line: result.semi ? `${score}. The result stands. You can play the semi again for free, or call it there.`
      : result.won ? `${score}. The board wants a word before the open-top bus.` : `${score}. The board wants a word. Bring a box for your desk.`,
    cancel: 'Look around', confirm: result.semi ? 'What’s next ▸' : 'See the board ▸',
    onConfirm: () => bus.emit('ui:openScreen', { id: 'quit' }),
  }).setAttribute('data-nrl-trial-over', result.semi ? 'semi' : 'final');
}

/** Mount the line and watch for the end of the attempt. Returns the teardown. */
export function initFinalsGuide(open: (id: string) => void): () => void {
  shown = false;
  const text = el('span');
  const go = button('', () => {
    const to = finalsPrompt(getState());
    if (to?.screen) open(to.screen); else if (to?.decision) openDecisions();
  }, { class: 'nrl-btn-primary' });
  const strip = el('div', { class: 'gf-guide', attrs: { role: 'status', hidden: '', 'data-nrl-finals-guide': '' } }, text);
  document.head.append(el('style', { text: CSS }));
  mount(strip);
  const render = (): void => {
    const prompt = finalsPrompt(getState());
    strip.hidden = !prompt || activeScreen() !== null || dialogOpen() || weekHeld() || playerMatchPending();
    if (!prompt || strip.hidden) return;
    text.textContent = prompt.text;
    go.textContent = prompt.decision ? 'Answer ▸' : prompt.screen === 'squad' ? 'Squad ▸' : 'Matchday ▸';
    if (prompt.screen || prompt.decision) strip.append(go); else go.remove();
  };
  const offs = [
    onScreenChange(key => {
      const state = getState(), mark = key === 'squad' || key === 'lineup' ? SEEN[key] : undefined;
      const seen = state.settings.hintsSeen ?? [];
      // Looking at the squad is worth its own visit, but nobody is sent back for it once the side is picked.
      const marks = mark === SEEN.lineup ? [SEEN.squad, SEEN.lineup] : mark ? [mark] : [];
      const add = state.week < FINAL_WEEK ? marks.filter(m => !seen.includes(m)) : [];
      if (add.length) setState({ settings: { ...state.settings, hintsSeen: [...seen, ...add] } });
      render();
    }),
    onDialogChange(render),
    bus.on('state:changed', render),
    ...(['week:advanced', 'season:ended'] as const).map(event => bus.on(event, () => {
      if (!trialOver(getState())) return render();
      whenNoMatch(() => { if (!shown) openTrialOver(); });
    })),
  ];
  render();
  return () => { offs.forEach(off => off()); strip.remove(); };
}
