import { bus } from '../core/events';
import { advanceInProgress } from '../core/advance';
import { getState, stateInstallation } from '../core/state';
import { gearDef } from '../data/gear';
import { animateCardUi, cardMotionAvailable } from './cardMotion';
import { gearIcon } from './clubLoop';
import { button, closeModal, el, openModal } from './dom';
import { clubHonourCaptain, honourStage } from './honoursArt';
import { whenNoMatch } from './updatePrompt';
import './seasonCelebration.css';

/** Receipts use the same short reveal in the match and on the grounds. */
export function revealSeasonMoment(node: HTMLElement): void {
  if (node.hasAttribute('data-season-revealed')) return;
  node.setAttribute('data-season-revealed', '');
  if (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  node.classList.add('nrl-season-reveal');
  if (!cardMotionAvailable()) return;
  animateCardUi(node, 'season-receipt', [
    { opacity: 0, transform: 'translateY(12px) scale(.98)' },
    { opacity: 1, transform: 'none' },
  ], 330);
  const burst = node.querySelector<HTMLElement>('[data-season-confetti]');
  if (burst) {
    animateCardUi(burst, 'season-confetti', [
      { opacity: 0, transform: 'scale(.5) translateY(20px)' },
      { opacity: 1, offset: .24 },
      { opacity: 0, transform: 'scale(1.18) translateY(34px)' },
    ], 960);
  }
}

/** The honour and its reward are published after League settlement. */
export function initMinorPremiershipCelebration(): () => void {
  return bus.on('season:minorPremier', ({ season, league, leader, unlockedLaces }) => {
    if (advanceInProgress()) return; // Batch timing and soak probes do not stop on presentation.
    const installation = stateInstallation();
    whenNoMatch(() => {
      const state = getState();
      if (installation !== stateInstallation() || state.sacked || state.season !== season) return;
      const captain = clubHonourCaptain(state);
      const item = gearDef('goldLaces');
      const keepGoing = button('Back to club', closeModal, { class: 'nrl-btn-primary' });
      const card = el('section', { class: 'nrl-season-moment nrl-minor-premiership',
        attrs: { 'data-minor-premiership': '', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'nrl-minor-premiership-title' } },
      el('p', { class: 'nrl-season-moment-kicker', text: `${league} · Season ${season}` }),
      el('h2', { text: 'Minor premiers!', attrs: { id: 'nrl-minor-premiership-title' } }),
      honourStage('shield', captain),
      el('p', { class: 'nrl-season-honour-caption' }, el('strong', { text: 'Minor Premiership Shield' }),
        captain ? el('span', {}, 'Captain ', el('bdi', { text: captain.player.name })) : ''),
      el('p', {}, el('bdi', { text: state.clubName }), ` · 1st on the ladder · ${leader.wins}W ${leader.losses}L ${leader.draws}D`),
      ...(unlockedLaces ? [el('div', { class: 'nrl-season-unlock', attrs: { 'data-minor-reward': 'goldLaces' } },
        gearIcon(item.id, { size: 48 }), el('div', {}, el('strong', { text: `${item.name} unlocked` }),
          el('p', { text: item.effect }), el('p', { class: 'nrl-season-moment-kicker', text: 'In Squad → Kit Bag' })))]
        : []),
      keepGoing);
      openModal(card, { class: 'nrl-minor-modal', cut: true });
      revealSeasonMoment(card);
      keepGoing.focus({ preventScroll: true });
    });
  });
}

/** Only the settlement event opens this card. Reopening History or continuing a
 * save can read the same score without replaying the celebration. */
export function initCareerCelebration(): () => void {
  return bus.on('career:completed', completion => {
    if (typeof document === 'undefined') return;
    const installation = stateInstallation();
    whenNoMatch(() => {
      const state = getState();
      if (installation !== stateInstallation() || state.careerCompletion !== completion) return;
      const result = completion;
      const rival = state.league.clubs.find(club => club.id === result.rivalId)?.name ?? result.rivalId;
      const difficulty = result.difficulty[0].toUpperCase() + result.difficulty.slice(1);
      const points = (value: number) => value.toLocaleString('en-AU');
      const keep = button('Keep playing', closeModal, { class: 'nrl-btn-primary' });
      const quit = button('Back to title', () => {
        closeModal();
        bus.emit('ui:openScreen', { id: 'quit' });
      });
      const card = el('section', { class: 'nrl-season-moment nrl-minor-premiership nrl-career-result',
        attrs: { 'data-career-result': '', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'career-title' } },
        el('p', { class: 'nrl-season-moment-kicker', text: 'Champions Series winners' }),
        el('h2', { text: 'Career complete!', attrs: { id: 'career-title' } }),
        honourStage('series'),
        el('p', { text: `Won 2–${result.seriesLosses} against ${rival} · Season ${result.season}, Week ${result.week}` }),
        el('strong', { text: `Career score ${points(result.score)}` }),
        el('p', { text: `Season score ${points(result.base)} · Sweep +${result.sweep}` }),
        el('p', { text: `Honours +${result.honours} · ${difficulty} +${result.bonus}` }),
        el('div', { class: 'nrl-career-honours' },
          el('span', { text: `New league titles ${result.titles}` }),
          el('span', { text: `Open Cup ${result.cups}` }),
          el('span', { text: `Break the Line ${result.breakTheLine}` }),
          el('span', { text: `Invitational ${result.invitational}` })),
        el('p', { text: 'Keep playing to win more trophies. Your score stays fixed.' }),
        el('div', { class: 'nrl-career-actions' }, keep, quit));
      openModal(card, { class: 'nrl-minor-modal', cut: true });
      revealSeasonMoment(card);
      keep.focus({ preventScroll: true });
    });
  });
}
