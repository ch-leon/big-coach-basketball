import { CARRY_TARGET, MICK_CARD, MICK_NAME, MICK_TARGET, derbyBranch, mickCardEarned } from '../../data/mickDerby';
import { openingLibrary } from '../../core/rogueliteProfile';
import { weekHeld } from '../../core/time';
import { portraitDataUrl } from '../../art/portrait';
import { kitFromColors } from '../../art/match/kit';
import { DEFAULT_PLAYER_COLORS } from '../../config';
import { bus } from '../../core/events';
import { downloadSave, getActiveSlot, saveIfChanged } from '../../core/save';
import { getState, setState, stateInstallation, type GameState } from '../../core/state';
import { careerNamespace } from '../../core/storage/local';
import { CHALLENGE_CALL_NAMES as names, CHALLENGE_EDITIONS, DUEL_CALL_NAMES, DUEL_CHALLENGE_RULE_VERSION,
  REGULAR_CHALLENGE_CLASHES, type ChallengeClash, type ChallengeEditionId, type ChallengeRole } from '../../data/individualChallengeRules';
import { challengeEngines, challengeFixture, contestCheckpoint, type ChallengeContest } from '../../data/individualChallenges';
import { playerStars } from '../../data/player';
import { eventOpportunities } from '../../systems/eventOpportunities';
import { previewWeeklyFatigue } from '../../systems/fatiguePreview';
import { challengeCalls } from '../../systems/individualChallengeEngine';
import { acknowledgeChallengeOutcome, captureChallengeAction, challengeAdvanceProblem, challengeOutcomeVisible, confirmChallengeAction, type ChallengeSelection } from '../../systems/individualChallengeCommit';
import { CHALLENGE_GEAR, closedDerbyCamp, challengeCover, challengeEntryPreview, challengeQualified, currentIndividualChallenge, type ChallengeAction, type ChallengeResult } from '../../systems/individualChallenges';
import { isSelectable, POSITION_SHORT } from '../../systems/lineup';
import { ROTATE_ON_CLASS } from '../orientation';
import { mountChallengeLane, type ChallengeLane, type LaneControls } from '../challengeLane';
import { setBackLayer } from '../back';
import { button, closeModal, closeScreen, el, openModal } from '../dom';
import { gearIcon } from '../clubLoop';
import { gearPrizeText } from '../gearCopy';
import { fitnessTone, playerCard } from '../parts';
import { markHintSeen } from '../tutorial';
import { fatigueBookingNote } from '../weeklyFatigue';
import { abilities, decided, duelVerdict, outcomeName, paragraph, playGuide, report } from './individualChallengeCopy';
import { fitnessPct } from './player';
import './individualChallenges.css';

const editions = Object.values(CHALLENGE_EDITIONS);
const crewKit = kitFromColors(['#b83e36','#fff2be'],'showground-crew');

const rivalClub = (s: GameState, id: string) => s.league.clubs.find(c => c.id === id)?.name ?? id;
const usesDuelRules = (contest: ChallengeContest) => contest.engineVersion === DUEL_CHALLENGE_RULE_VERSION;
const guideKey = (contest: ChallengeContest) => `big-mick-guide-${contest.engineVersion}`;
const scoreText = (player: number, crew: number, personalTarget = false) =>
  `You ${player} – ${crew} Crew${personalTarget ? ` · Carry points ${player}/${CARRY_TARGET}` : ''}`;
const turnText = (index: number, role: ChallengeRole, bonus: boolean) =>
  bonus ? 'Bonus · Break through to win' : `Clash ${index+1}/${REGULAR_CHALLENGE_CLASHES} · Your ${role === 'carry' ? 'carry' : 'tackle'}`;

function control(label: string, key: string, fn: () => void, primary = false): HTMLButtonElement {
  const node = button(label,fn,primary ? {class:'nrl-btn-primary'} : {});
  node.setAttribute('data-challenge-' + key,'');
  return node;
}

function pastContests(state: GameState, editionId: ChallengeEditionId) {
  return (state.competitions?.individualChallenges ?? []).filter(r => r.clubId === state.clubId && r.editionId === editionId
    && r.season < state.season && (r.status === 'completed' || r.status === 'interrupted' || r.status === 'cancelled'));
}

export function buildIndividualChallengeCards(state: GameState): HTMLElement[] {
  if (!state.competitions?.leagueCareer || state.competitions.leagueCareer.phase === 'initial-choice') return [];
  const opportunities = eventOpportunities(state);
  const branch = derbyBranch(state);
  return editions.flatMap(edition => {
    const record = currentIndividualChallenge(state,edition.id);
    const offer = opportunities.find(event => event.id === edition.id);
    const closed = edition.id === 'showground' ? closedDerbyCamp(state) : null;
    if (!record && !offer && !closed && !pastContests(state,edition.id).length) return [];
    const visible = challengeOutcomeVisible(state, edition.id);
    let detail = offer?.detail ?? closed ?? 'Past contests';
    let label = offer?.status === 'locked' ? 'Invitation details' : offer ? 'Event details' : 'Contest report';
    if (record?.status === 'booked') {
      detail = `${record.participantName} · Away Week ${edition.eventWeek} · Back Week ${edition.returnWeek}`;
      label = state.week === edition.eventWeek ? 'Contest decision' : 'View booking';
    } else if (record && !visible) {
      detail = 'Saved checkpoint · Device confirmation required';
      label = 'Resume contest';
    } else if (record?.status === 'coaching') {
      detail = `${record.participantName} · ${record.contest!.progress.clashIndex} clashes played`;
      label = 'Resume coaching';
    } else if (record?.status === 'ready-for-interval' || record?.status === 'completed') {
      detail = record.status === 'completed' ? 'Player returned · Award settled' : `Contest complete · Back before Week ${edition.returnWeek}`;
      label = 'Contest report';
    } else if (record?.status === 'interrupted') {
      detail = 'Contest interrupted · Player returned without an award';
      label = 'Contest report';
    } else if (record?.status === 'cancelled' && !offer) {
      detail = closed ?? 'Entry cancelled';
    }
    if (edition.id === 'showground' && branch?.decision === 'pending' && offer?.status === 'available') label = 'Mick’s derby offer';
    const opener = control(label,'open',()=>openIndividualChallenge(edition.id,
      () => document.querySelector(`[data-challenge-open="${edition.id}"]`)));
    opener.setAttribute('data-challenge-open',edition.id);
    opener.setAttribute('aria-haspopup','dialog');
    return el('section',{class:'duel-card',attrs:{'data-challenge-card':edition.id}},
      el('div',{},el('h3',{text:edition.name}),paragraph(detail)),opener);
  });
}

function matchupStrip(turn: string, tally: HTMLElement, runner: HTMLElement, tackler: HTMLElement): HTMLElement {
  return el('div', { class: 'duel-matchup' }, runner,
    el('div', { class: 'duel-bug' }, el('span', { text: turn }), tally), tackler);
}

export function openIndividualChallenge(editionId: ChallengeEditionId, findOpener?: () => HTMLElement | null): HTMLElement {
  const edition = CHALLENGE_EDITIONS[editionId];
  const slot = getActiveSlot();
  const namespace = careerNamespace();
  const originalOpener = document.activeElement;
  let installation = stateInstallation();
  let review: ChallengeSelection | null = null;
  let playerId = '';
  let watching: ChallengeClash | null = null;
  let busy = false;
  let lane: LaneControls | null = null;
  let disposeState: (()=>void) | null = null;
  let status = '';
  let activeGuide: string | null = null;
  let guideOpenedByButton = false;
  const title = el('h2',{text:edition.name,attrs:{id:'duel-title'}});
  const leave = control('Back to club','leave',()=>{closeScreen();closeModal();});
  const help = control('', 'help', () => {
    const contest = currentIndividualChallenge(getState(), editionId)?.contest;
    if (contest) showGuide(contest, true);
  });
  help.classList.add('duel-icon');
  help.setAttribute('aria-label', 'How to play');
  help.setAttribute('aria-haspopup', 'dialog');
  help.setAttribute('title', 'How to play');
  help.append(el('span', { text: 'i', attrs: { 'aria-hidden': 'true' } }));
  const headerActions = el('div', { class: 'duel-top-actions' }, leave);
  const body = el('div',{class:'duel-body',attrs:{tabindex:'0',role:'region','aria-label':'Contest details'}});
  const stage = el('div',{class:'duel-stage-wrap'});
  const actions = el('div',{class:'duel-footer'});
  const content = el('div',{class:'duel-dialog',attrs:{role:'dialog','aria-modal':'true','aria-labelledby':'duel-title','data-challenge-dialog':editionId}},
    el('header',{},title,headerActions),el('div',{class:'duel-middle'},stage,body),actions);
  const guideBody = el('div', { class: 'duel-help-body', attrs: { tabindex: '0', role: 'region', 'aria-label': 'Rules and scoring' } });
  const understood = control('Got it', 'help-close', dismissGuide, true);
  const helpLayer = el('div', { class: 'duel-help', attrs: { hidden: '', 'data-challenge-guide': '', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'duel-help-title' } },
    el('section', { class: 'duel-help-card' },
      el('h3', { text: 'How to play', attrs: { id: 'duel-help-title' } }), guideBody,
      el('div', { class: 'duel-help-actions' }, understood)));
  const modal = openModal(el('div', { class: 'duel-shell' }, content, helpLayer),{class:'duel-modal',cut:true,restoreFocus:false,onRemove:()=>{
    lane?.close(); lane=null; disposeState?.();
    document.removeEventListener('keydown', dialogKeys, true);
    const opener = findOpener?.() ?? (originalOpener?.isConnected && originalOpener !== document.body
      ? originalOpener : document.querySelector<HTMLElement>('[data-hud="advance"]'));
    if (opener?.isConnected && 'focus' in opener) (opener as HTMLElement).focus();
  }});
  // Back closes the help first, like Escape, so the guide counts as seen.
  setBackLayer(helpLayer, dismissGuide);
  const stillHere = () => modal.isConnected && slot === getActiveSlot() && namespace === careerNamespace();
  function owns(): boolean {
    if (stillHere() && stateInstallation() === installation) return true;
    if (modal.isConnected) closeModal();
    return false;
  }
  function focus(selector: string): void { content.querySelector<HTMLElement>(selector)?.focus(); }
  function focusCheckpoint(): void {
    (actions.querySelector<HTMLElement>('[data-challenge-call]') ?? body).focus();
  }
  function showGuide(contest: ChallengeContest, fromButton = false): void {
    if (activeGuide !== null || busy || !owns()) return;
    activeGuide = guideKey(contest);
    guideOpenedByButton = fromButton;
    guideBody.replaceChildren(...playGuide(usesDuelRules(contest)));
    if (editionId === 'invitational' && derbyBranch(getState())) guideBody.append(paragraph(MICK_TARGET));
    content.setAttribute('inert', '');
    helpLayer.removeAttribute('hidden');
    understood.focus();
  }
  function dismissGuide(): void {
    if (activeGuide === null || !owns()) return;
    const { settings } = getState();
    const seen = markHintSeen(settings, activeGuide);
    activeGuide = null;
    helpLayer.setAttribute('hidden', '');
    content.removeAttribute('inert');
    if (settings !== seen) {
      setState({ settings: seen });
      saveIfChanged(getState());
    }
    if (guideOpenedByButton) help.focus();
    else focusCheckpoint();
  }
  function capture(action: ChallengeAction): ChallengeSelection | null {
    if (!owns() || busy || activeGuide !== null) return null;
    const result = captureChallengeAction(editionId,action);
    if (!result.ok) { status=result.message; render(); return null; }
    return result.selection;
  }
  function inspect(action: ChallengeAction): void {
    const selection=capture(action);
    if (!selection) return;
    review=selection; status=''; render(); focus('[data-challenge-confirm]');
  }
  function run(action: ChallengeAction): void {
    const selection=capture(action);
    if (selection) void submit(selection);
  }
  async function submit(selection: ChallengeSelection | null): Promise<void> {
    if (busy || !owns()) return;
    busy=true;
    const action = selection?.action;
    review=null;
    status=selection ? 'Saving your choice…' : 'Confirming the saved checkpoint…';
    // Hide every prior score and all controls while the new revision is being
    // saved. Never render an outcome from state:changed during native mirroring.
    render();
    let result: ChallengeResult;
    let expectedInstallation = installation;
    try {
      const pending = selection ? confirmChallengeAction(selection) : acknowledgeChallengeOutcome(editionId);
      // Local installation is synchronous. Never attach a native completion to
      // a career loaded while its acknowledgement was still in flight.
      expectedInstallation = stateInstallation();
      result = await pending;
    }
    catch { result = {ok:false,reason:'storage',message:'The checkpoint could not be confirmed. Reopen the saved contest or retry.'}; }
    busy=false;
    if (!stillHere()) return;
    if (expectedInstallation !== stateInstallation() || (!result.ok && result.reason === 'stale') || (result.ok && result.state !== getState())) { closeModal(); return; }
    installation=stateInstallation();
    status=result.ok ? '' : result.message;
    const current=currentIndividualChallenge(getState(),editionId);
    if (result.ok && challengeOutcomeVisible(result.state,editionId) && action?.kind==='call') {
      watching=current?.contest?.clashes[current.contest.clashes.length-1] ?? null;
    }
    render();
    if (watching) focus('[data-challenge-skip]');
    else if (activeGuide === null) focusCheckpoint();
  }
  function checkpoint(): void {
    if (!owns()) return;
    watching=null; status=''; render();
    if (activeGuide === null) focusCheckpoint();
  }

  function render(): void {
    lane?.close(); lane=null;
    body.replaceChildren(); stage.replaceChildren(); actions.replaceChildren();
    content.removeAttribute('data-live');
    headerActions.replaceChildren(leave);
    body.scrollTop=0;
    const s=getState();
    const record=currentIndividualChallenge(s,editionId);
    leave.textContent=record?.status==='coaching' || watching ? 'Save & exit' : 'Back to club';
    if (status) body.append(el('p',{class:'duel-status',text:status,attrs:{role:'status','data-challenge-status':''}}));
    const branch = derbyBranch(s);
    if (branch && editionId === 'invitational' && !closedDerbyCamp(s)) {
      body.append(paragraph(MICK_TARGET));
      if (record?.contest) body.append(paragraph(`Regular carry points: ${record.contest.progress.playerScore} / ${CARRY_TARGET}.`));
    }
    if (busy) return;
    if (!challengeOutcomeVisible(s,editionId)) {
      body.append(el('h3',{text:'Confirm saved checkpoint'}),paragraph('Your choice is saved locally. Confirm the device copy to see the result and continue.'));
      actions.append(control('Export career','export',()=>{ if(owns()) downloadSave(getState()); }),
        control('Retry confirmation','retry',()=>void submit(null),true));
      return;
    }
    if (watching && record?.contest) { renderWatch(s,record.contest,watching); return; }
    if (review) {
      const text = review.action.kind === 'interrupt' ? 'Return this player to the club now? The interrupted contest grants no award.'
        : `Withdraw ${record?.participantName} before departure? Your player stays available for the club fixture. ${branch && editionId === 'showground' ? 'This closes Mick’s derby offer.' : ''}`;
      body.append(paragraph(text)); confirmation(); return;
    }
    if (record?.status==='coaching' && record.contest) { renderCoach(s,record.contest); return; }
    if (record?.status==='booked') {
      const cover=challengeCover(s,editionId,record.participantId);
      body.append(el('h3',{text:`${record.participantName} is booked`}),paragraph(`Misses Week ${edition.eventWeek} against ${rivalClub(s,record.opponentId)}. Back before Week ${edition.returnWeek}.`),
        paragraph(cover.reason ? `Starting will cancel this entry. ${cover.reason}` : (cover.cover ? `${cover.cover.name} covers the ${cover.role} place.` : 'The starting side and bench have cover.')));
      const fatigue = bookingFatigue(s, record.participantId);
      if (fatigue) body.append(fatigue);
      if (s.week===edition.eventWeek) actions.append(control('Withdraw','withdraw',()=>inspect({kind:'withdraw'})),control('Start contest','start',()=>run({kind:'start'}),true));
      else actions.append(control('Cancel booking','cancel',()=>inspect({kind:'cancel'})));
    } else if (record && ['ready-for-interval','completed','interrupted'].includes(record.status)) {
      const advanceProblem = record.status === 'ready-for-interval' ? challengeAdvanceProblem(s) : null;
      if (advanceProblem) body.append(el('p',{class:'duel-status',text:advanceProblem,attrs:{role:'status'}}));
      body.append(report(record,record.contest?.edition ?? edition,challengeQualified(s),!!branch));
      if (branch && record.status === 'completed') {
        if (editionId === 'showground') body.append(paragraph(`${MICK_NAME} earned a personal invitation. Register in Week ${CHALLENGE_EDITIONS.invitational.bookingEndWeek}.`));
        else if (mickCardEarned(branch,[record])) body.append(paragraph(
          (record.contest!.progress.result === 'won' ? 'Invitational title won.' : 'Carry target reached.')
          + (openingLibrary().includes(MICK_CARD) ? ' Finn Marlow is in your permanent library.' : ' Card earned. Reopen the career to retry saving it to the library.')));
        else body.append(paragraph(`Card target missed by ${CARRY_TARGET-record.contest!.progress.playerScore} carry points.`));
      }
      const margins=(s.competitions?.individualChallenges ?? []).filter(r=>r.participantId===record.participantId && r.editionId===editionId && r.status==='completed' && r.contest)
        .map(r=>r.contest!.progress.playerScore-r.contest!.progress.crewScore);
      if (margins.length) body.append(paragraph(`${record.participantName}’s best settled margin in this edition: ${Math.max(...margins)}.`));
    } else {
      const offer = eventOpportunities(s).find(event => event.id === editionId);
      const closed = editionId === 'showground' ? closedDerbyCamp(s) : null;
      if (offer?.status === 'available') renderOffer(s);
      else if (record?.status === 'cancelled') body.append(report(record,edition,challengeQualified(s)));
      else if (closed) body.append(paragraph(closed));
      else if (offer?.status === 'locked') body.append(paragraph(offer.detail));
    }
    const previous=pastContests(s,editionId).sort((a,b)=>b.season-a.season);
    if (previous.length) body.append(el('details',{},el('summary',{text:'Past contests'}),...previous.map(r=>report(r,r.contest?.edition ?? edition,challengeQualified(s)))));
    if (!body.children.length) body.append(paragraph('Registration is closed.'));
  }
  function confirmation(): void {
    actions.append(control('Back','back',()=>{review=null;render();body.focus();}),
      control('Confirm','confirm',()=>{ if(review) void submit(review); },true));
  }
  function bookingFatigue(s: GameState, id: string): HTMLElement | undefined {
    return fatigueBookingNote(previewWeeklyFatigue(s, { week: edition.eventWeek, playerId: id }, weekHeld()), id);
  }
  function renderOffer(s: GameState): void {
    const branch = derbyBranch(s);
    const derbyOffer = branch && editionId === 'showground';
    if (derbyOffer) {
      const fixture = s.competitions && challengeFixture(s.competitions,s.season,s.clubId,editionId)?.fixture;
      const projection = challengeCover(s,editionId,branch.participantId);
      const cover = projection.cover;
      const opponent = fixture && rivalClub(s,fixture.homeId === s.clubId ? fixture.awayId : fixture.homeId);
      body.append(el('h3',{text:'Big Mick’s derby offer'}),
        el('strong',{text:`Round ${fixture?.round ?? '–'} derby · Week ${edition.eventWeek} vs ${opponent ?? 'your local rival'}`}),
        paragraph(projection.reason ?? (cover
          ? `${MICK_NAME} misses the derby. ${cover.name} (${POSITION_SHORT[cover.position]}) covers ${projection.starterPosition ?? 'the bench'}${projection.starterPosition && cover.position !== projection.starterPosition ? ' out of position' : ''}.`
          : `${MICK_NAME} misses the derby. The selected side already has cover.`)),
        paragraph(`Camp earns ${edition.completionXp} base XP and a personal invitation even in a loss.`),paragraph(MICK_TARGET));
      actions.append(control('Keep him for the derby','keep',()=>run({kind:'keep'})));
    }
    const gearId = CHALLENGE_GEAR[editionId];
    const gear = gearPrizeText(s, gearId, 'Win the contest');
    body.append(paragraph(`Free entry · Away Week ${edition.eventWeek} · Back Week ${edition.returnWeek}`),
      ...(gear ? [el('p', { class: 'duel-gear-prize' }, gearIcon(gearId), gear)] : []),
      // Scripted opponents have an ID and no playing position. Use their ID-only build.
      el('div',{class:'duel-crew'},...edition.opponents.map(r=>el('div',{},
        el('img',{attrs:{src:portraitDataUrl(r.id,crewKit),alt:'',width:'28',height:'32'}}),el('strong',{text:r.name})))));
    const eligible = s.squad.filter(p => branch ? p.id === branch.participantId : isSelectable(p));
    if (!eligible.length) {
      body.append(paragraph(branch ? `${MICK_NAME} is unavailable.` : 'No fit, unbanned squad players available.'));
      return;
    }
    if (branch) playerId = branch.participantId;
    else if (!eligible.some(p => p.id === playerId)) playerId = '';
    const label = branch ? 'Entrant' : 'Choose your entrant';
    const kit = kitFromColors(s.league.clubs.find(c => c.id === s.clubId)?.colors ?? DEFAULT_PLAYER_COLORS, s.clubId);
    const summary = el('div',{class:'duel-entry-summary',attrs:{'data-challenge-preview':'','aria-live':'polite'}});
    const confirm = control(derbyOffer ? 'Send Finn to camp' : 'Confirm','confirm',()=>run({kind:'book',participantId:playerId}),true);
    const cards = eligible.map(p => {
      const pct = fitnessPct(p);
      const unavailable = p.injuredWeeks > 0 ? 'Injured' : (p.suspendedWeeks ?? 0) > 0 ? 'Suspended' : null;
      const card = playerCard({
        portrait: portraitDataUrl(p,kit), name: p.name, stars: playerStars(p), position: POSITION_SHORT[p.position],
        fitness: {tone:unavailable ? 'alert' : fitnessTone(pct),word:unavailable ?? `Fit ${pct}%`},
        onClick: () => {
          if (!owns() || busy) return;
          playerId = p.id;
          status = '';
          body.querySelector('[data-challenge-status]')?.remove();
          showSelection();
          (confirm.disabled ? card : confirm).focus({preventScroll:true});
        },
      });
      card.setAttribute('data-challenge-player',p.id);
      return card;
    });
    function showSelection(): void {
      cards.forEach(card => card.setAttribute('aria-pressed', String(card.getAttribute('data-challenge-player') === playerId)));
      confirm.disabled = true;
      confirm.removeAttribute('aria-describedby');
      summary.replaceChildren();
      if (!playerId) return;
      const preview = challengeEntryPreview(s,editionId,playerId);
      if (!preview.ok) {
        summary.append(el('p',{class:'duel-status',text:preview.message}));
        return;
      }
      const cover = preview.cover ? `${preview.cover.name} (${POSITION_SHORT[preview.cover.position]}) covers` : 'Matchday squad covered';
      summary.append(
        el('strong',{text:preview.actor.name}),
        abilities(preview.actor, true),
        el('small',{text:`Misses ${rivalClub(s,preview.opponentId)} · ${cover}`}));
      const fatigue = bookingFatigue(s, playerId);
      if (fatigue) {
        summary.append(fatigue);
        const noteId = fatigue.getAttribute('id');
        if (noteId) confirm.setAttribute('aria-describedby', noteId);
      }
      confirm.disabled = false;
    }
    body.append(el('h3',{text:label,attrs:{id:'duel-entrant-label'}}),
      el('div',{class:'duel-player-grid',attrs:{role:'group','aria-labelledby':'duel-entrant-label'}},...cards));
    actions.append(summary,confirm);
    showSelection();
  }
  function startLane(s: GameState, contest: ChallengeContest, header: HTMLElement,
    action: Pick<ChallengeLane, 'opponentId' | 'role' | 'defence' | 'clash' | 'onOutcome'>, result?: HTMLElement): void {
    content.setAttribute('data-live','');
    const viewport = el('div', { class: 'duel-lane', attrs: { 'data-challenge-lane': '', role: 'img', 'aria-label': 'Challenge lane and scoring marker' } });
    stage.append(header, el('div', { class: 'duel-arena' }, viewport, ...(result ? [result] : [])));
    const player = s.squad.find(p => p.id === contest.actor.id);
    lane = mountChallengeLane({
      element: viewport, editionId, clubId: s.clubId,
      colors: s.league.clubs.find(c => c.id === s.clubId)?.colors ?? DEFAULT_PLAYER_COLORS,
      playerId: contest.actor.id, ...(player ? { position: player.position } : {}),
      ...(player?.appearanceKey ? { appearanceKey: player.appearanceKey } : {}), ...action,
      onFinish: () => { if (action.clash && watching === action.clash && viewport.isConnected) checkpoint(); },
    });
  }
  function renderWatch(s:GameState, contest: ChallengeContest, clash:ChallengeClash):void {
    const callNames = usesDuelRules(contest) ? DUEL_CALL_NAMES : names;
    const rival = contest.edition.opponents[Math.min(2, Math.floor(clash.clashIndex / 2))]!;
    const ownCarry = clash.role === 'carry';
    const personalTarget = editionId === 'invitational' && !!derbyBranch(s);
    const { playerScore, crewScore } = contest.progress;
    const beforePlayer = playerScore - (!clash.bonus && ownCarry ? clash.score : 0);
    const beforeCrew = crewScore - (!clash.bonus && !ownCarry ? clash.score : 0);
    const tally = el('strong', { class: 'duel-tally', text: scoreText(beforePlayer, beforeCrew, personalTarget), attrs: { 'data-challenge-tally': '' } });
    const header = matchupStrip(turnText(clash.clashIndex, clash.role, clash.bonus), tally,
      el('div', { class: 'duel-athlete', attrs: { 'data-challenge-attack': clash.attack } },
        el('span', { text: ownCarry ? 'You' : rival.name }),
        el('strong', { text: callNames[clash.attack] })),
      el('div', { class: 'duel-athlete', attrs: { 'data-challenge-defence': clash.defence } },
        el('span', { text: ownCarry ? rival.name : 'You' }),
        el('strong', { text: callNames[clash.defence] })));
    const result = el('div', { class: 'duel-outcome', attrs: { role: 'status', 'aria-atomic': 'true', 'data-challenge-outcome': '' } });
    const onOutcome = () => {
      if (!result.isConnected || watching !== clash || !owns()) return;
      tally.textContent = scoreText(playerScore, crewScore, personalTarget);
      result.setAttribute('data-score', String(clash.score));
      const goesYourWay = clash.score === (ownCarry ? 2 : 0);
      result.setAttribute('data-favour', clash.score === 1 && !clash.bonus ? 'even' : goesYourWay ? 'you' : 'crew');
      const points = clash.bonus ? (clash.score === 2 ? 'Title won' : 'Mick retains the title')
        : `+${clash.score} · ${ownCarry ? 'Your side' : 'Mick’s crew'}`;
      const verdict = duelVerdict(clash);
      result.append(el('strong', { text: outcomeName[clash.score] }), el('span', { text: verdict ? `${verdict} · ${points}` : points }));
    };
    startLane(s, contest, header, { opponentId: rival.id, role: clash.role, defence: clash.defence, clash, onOutcome }, result);
    let paused=false;
    const pause=control('Pause','pause',()=>{paused=!paused;lane?.pause(paused);pause.textContent=paused?'Resume':'Pause';pause.setAttribute('aria-pressed',String(paused));});
    pause.setAttribute('aria-pressed','false');
    actions.append(pause,control('Skip action','skip',checkpoint));
  }
  function renderCoach(s:GameState, contest:ChallengeContest):void {
    if (challengeEngines[contest.engineVersion]?.status === 'retired') {
      body.append(paragraph('This version of the contest has retired. Return the player to club availability without an award.'));
      actions.append(control('Resolve interruption','interrupt',()=>inspect({kind:'interrupt'}),true)); return;
    }
    const cp = contestCheckpoint(contest);
    if (!cp) return;
    const duel = usesDuelRules(contest);
    const callNames = duel ? DUEL_CALL_NAMES : names;
    const ownCarry = cp.role === 'carry';
    const turn = turnText(cp.clashIndex, cp.role, cp.bonus);
    const sealed = decided(contest.progress);
    const header = matchupStrip(sealed ? `${turn} · ${sealed}` : turn,
      el('strong', { class: 'duel-tally', text: scoreText(cp.playerScore, cp.crewScore, editionId === 'invitational' && !!derbyBranch(s)) }),
      el('div', { class: 'duel-athlete' }, el('strong', { text: ownCarry ? 'You' : cp.opponent.name })),
      el('div', { class: 'duel-athlete' }, el('strong', { text: ownCarry ? cp.opponent.name : 'You' })));
    startLane(s, contest, header, { opponentId: cp.opponent.id, role: cp.role, defence: !duel && ownCarry ? cp.opponent.defence : 'track' });

    headerActions.prepend(help);
    const choices = el('div', { class: 'duel-choices', attrs: { role: 'group', 'aria-label': ownCarry ? 'Choose a carry' : 'Choose a tackle' } });
    for (const call of challengeCalls(cp)) {
      const pick = control(callNames[call], 'call', () => run({ kind: 'call', call }));
      pick.setAttribute('data-challenge-call', call);
      choices.append(pick);
    }
    actions.append(choices);
    if (!s.settings.hintsSeen?.includes(guideKey(contest))) showGuide(contest);
  }

  function dialogKeys(event: KeyboardEvent): void {
    if (!modal.isConnected || document.documentElement.classList.contains(ROTATE_ON_CLASS)) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      if (activeGuide !== null) dismissGuide();
      else closeModal();
      return;
    }
    if (event.key !== 'Tab') return;
    // WebKit may skip ordinary buttons in native Tab order. Drive both directions
    // through the open dialog, including when a redraw removed the focused node.
    const scope = activeGuide === null ? content : helpLayer;
    const controls = Array.from(scope.querySelectorAll<HTMLElement>('button:not(:disabled),summary,[tabindex="0"]'))
      .filter(node => node.getClientRects().length > 0 && !node.closest('[hidden]'));
    if (!controls.length) return;
    const index = controls.indexOf(document.activeElement as HTMLElement);
    const next = index < 0 ? event.shiftKey ? controls.length-1 : 0
      : (index + (event.shiftKey ? -1 : 1) + controls.length) % controls.length;
    event.preventDefault();
    event.stopPropagation();
    controls[next]!.focus();
  }
  document.addEventListener('keydown', dialogKeys, true);
  disposeState=bus.on('state:changed',()=>{
    if (busy) return;
    // A different installation or a different slot owns its own UI. Routine
    // management edits invalidate pending previews before their next confirm.
    if (!owns()) return;
    review=null;
    if (!watching) render();
  });
  render();
  if (activeGuide === null) leave.focus();
  return modal;
}
