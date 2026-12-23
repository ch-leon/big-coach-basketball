import { track } from '../../analytics';
import { facilityArt } from '../../art/grounds/facilities';
import { kitPreviewArt } from '../../art/kitPreview';
import { appearanceFor } from '../../art/prototype/player';
import { kitFromColors } from '../../art/match/kit';
import { LOOKS, drawPlayerFrame } from '../../art/match/players';
import { encodeCanvas, portraitDataUrl } from '../../art/portrait';
import { clubReady, demoBlocked } from '../../commercial/demo';
import { getEntitlementService } from '../../commercial/entitlements';
import { DEFAULT_PLAYER_COLORS } from '../../config';
import { bus } from '../../core/events';
import { getState } from '../../core/state';
import { FACILITY_CATALOG } from '../../data/facility';
import { overallRating } from '../../data/player';
import { commitFirstChoice, firstChoices, type FirstBuild, type FirstChoice } from '../../prologue/firstDay';
import { salaryDemand } from '../../systems/cap';
import { POSITION_SHORT } from '../../systems/lineup';
import { fmtMoney } from '../../utils/money';
import { reloadApp, setBackLayer } from '../back';
import { coachLine } from '../coachVoice';
import { button, closeModal, el, openModal } from '../dom';
import { buildPaywall, ensurePaywallStyles } from '../screens/paywall';
import { LOCAL_CSS } from './localStyle';

const BENEFIT: Record<FirstBuild['id'], string> = {
  trainingPaddock: 'Run training sessions',
  weightsRoom: 'Build strength',
  canteen: 'Lift morale',
  sponsorBoard: 'Bring in income',
};

function action(label: string, id: string, click: () => void, primary = false) {
  const btn = button(label, click, { class: primary ? 'nrl-btn-primary' : '' });
  btn.setAttribute('data-nrl-local-' + id, '');
  return btn;
}

// Keep the real pitch visible. A full-screen modal makes the dock and unrelated
// club purchases inert until the coach leaves or ownership changes.
export function showFirstDay(): Promise<void> {
  const initial = getState();
  const id = initial.prologue?.runId;
  if (!id || !demoBlocked(initial)) return Promise.resolve();
  const kit = kitFromColors(initial.league.clubs.find(c => c.id === initial.clubId)?.colors ?? DEFAULT_PLAYER_COLORS, initial.clubId);
  const model = initial.squad[0];
  const preview = kitPreviewArt();
  const jersey = preview && model
    ? preview(appearanceFor(model.appearanceKey ?? model.id, model.position), kit, 1, 'front')
    : encodeCanvas(drawPlayerFrame(kit, LOOKS[0]!, 'idle', 0));
  const name = initial.clubName;
  const ground = initial.groundName || name + ' Oval';
  const root = el('section', { class: 'gf-local', attrs: {
    'data-nrl-local': '', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'First day at ' + ground,
  }});
  const area = el('div', { class: 'gf-local-area' });
  root.append(el('style', { text: LOCAL_CSS }), area);
  const later = () => reloadApp();
  const replay = () => {
    history.replaceState(null, '', location.pathname + location.search + '#replay-prologue');
    reloadApp();
  };
  // System Back steps out of a list or the offer, otherwise it is "‹ Careers".
  let stepBack = later;
  const back = () => action('‹ Careers', 'exit', later);
  const done = new Promise<void>(resolve => {
    const release = getEntitlementService().onChange(() => {
      if (!demoBlocked() && root.isConnected) closeModal();
    });
    openModal(root, { fullScreen: true, onRemove: () => {
      release();
      // Only ownership may reveal the club. Any other close (a dialog that
      // replaced this one, say) would leave a locked career playable.
      if (demoBlocked()) later();
      resolve();
    } });
  });
  setBackLayer(root, () => stepBack());
  const error = el('div', { class: 'gf-local-error', attrs: { role: 'alert' } });
  const choose = (quote: FirstChoice) => {
    if (!root.isConnected || getState().prologue?.runId !== id) return;
    const result = commitFirstChoice(quote);
    if (!result.ok) { error.textContent = result.message; return; }
    showGround();
  };

  function card(q: FirstChoice) {
    const build = q.kind === 'build';
    const label = build ? FACILITY_CATALOG[q.id].name : q.player.name;
    const icon = build ? encodeCanvas(facilityArt(q.id, 1).buf) : portraitDataUrl(q.player, kit);
    const detail = build
      ? `${BENEFIT[q.id]} · ${fmtMoney(FACILITY_CATALOG[q.id].upkeep)}/week`
      : `${POSITION_SHORT[q.player.position]} · ${Math.round(overallRating(q.player))} OVR · ${fmtMoney(salaryDemand(q.player))}/season`;
    const btn = action('', q.kind + '-' + q.id, () => choose(q));
    btn.classList.add('gf-local-choice');
    btn.append(el('img', { attrs: { src: icon, alt: '' } }),
      el('div', {}, el('strong', { text: label }), el('small', { text: detail }),
        el('span', { text: (build ? 'Build ' : 'Sign ') + fmtMoney(q.cost) + '  ▸' })));
    return btn;
  }

  function list(mode: FirstChoice['kind']) {
    const s = getState();
    const choices = firstChoices(s);
    const building = mode === 'build';
    const options = building ? choices.builds : choices.signings;
    stepBack = showGround;
    error.textContent = options.length ? '' : 'No affordable choices. Reopen your club to try again.';
    const panel = el('div', { class: 'gf-local-panel' },
      el('div', { class: 'gf-local-title' }, action('‹ Grounds', 'back', showGround),
        el('h2', { text: building ? 'First facility' : 'First signing' }),
        el('b', { class: 'nrl-num', text: fmtMoney(s.money) })),
      error,
      el('div', { class: 'gf-local-options' }, ...options.map(card)),
      el('div', { class: 'gf-local-caption', text: building
        ? 'Pick one. We’ll put it on a free plot. You can move it later.'
        : 'The fee comes out now. The salary counts towards your cap.' }));
    area.replaceChildren(panel);
    panel.querySelector('button')?.focus({ preventScroll: true });
  }

  // Only the coach asking to play on brings the offer up (#1321).
  function showOffer() {
    stepBack = showGround;
    ensurePaywallStyles();
    const offer = buildPaywall({
      reason: 'demo', club: { name, ground, jersey, later: showGround, replay },
      devLogin: import.meta.env.DEV, webCheckoutUrl: import.meta.env.VITE_WEB_CHECKOUT_URL || undefined,
    }, () => { if (root.isConnected && !demoBlocked()) closeModal(); });
    area.replaceChildren(el('div', { class: 'gf-local-panel gf-local-offer' }, offer));
    track('unlock_offer_viewed', { entry: 'demo' });
  }

  function showGround() {
    stepBack = later;
    const s = getState();
    const built = s.facilities.find(f => f.id === s.prologue?.firstFacility);
    const signed = s.squad.find(p => p.id === s.prologue?.firstSigning);
    const ready = clubReady(s);
    const line = ready ? 'One up and one signed. That’ll do for a first day. Week 1’s there when you want it.'
      : built ? `${FACILITY_CATALOG[built.defId].name}’s up. Now, who gets the first jersey?`
      : signed ? `${signed.name}’s signed. Best give the new bloke somewhere to train or grab a feed.`
      : 'Bit quieter than Reapers Park. Reckon the Academy and the Coach’s Office will fit here one day.';
    const buttons = el('div', { class: 'gf-local-actions' });
    if (!built) buttons.append(action('Build a facility', 'build', () => list('build'), true));
    if (!signed) buttons.append(action('Sign a player', 'sign', () => list('sign'), !!built));
    if (ready) buttons.append(action('Play Week 1 ▸', 'play-on', showOffer, true));
    const controls = el('div', { class: 'gf-local-controls' }, coachLine(line, { mood: built || signed ? 'pleased' : 'straight' }), buttons);
    if (!built && !signed) controls.classList.add('gf-local-arrival');
    area.replaceChildren(el('div', { class: 'gf-local-ground' },
      el('div', { class: 'gf-local-strip' },
        el('img', { attrs: { src: jersey, alt: 'Your jersey' } }),
        el('div', {}, el('h2', { text: name }), el('span', { text: ground + ' · Local League' })),
        el('b', { class: 'nrl-num', text: fmtMoney(s.money) }), back()),
      el('div', { class: 'gf-local-bottom' }, controls,
        el('div', { class: 'gf-local-caption', text: ready
          ? 'Your club is saved. Playing on needs the full game.' : 'Free today · Build once and sign once. Unlock to play Week 1.' }))));
  }

  // A reload at the boundary counts too. The analytics milestone belongs to the
  // same saved career and deduplicates completion across those visits.
  if (clubReady(initial)) bus.emit('commercial:clubReady', undefined);
  showGround();
  return done;
}
