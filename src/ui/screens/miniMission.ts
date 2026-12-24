import { bus } from '../../core/events';
import { getState, stateInstallation, type GameState } from '../../core/state';
import { activePack } from '../../content';
import { playerStars, positionLabel, shownStats, positionWord } from '../../data/player';
import { effectiveRating, LINEUP_SLOTS } from '../../systems/lineup';
import { miniMissionMember } from '../../systems/miniMissions/participants';
import { conditioningPrice, conditioningStamina, conditioningTrainingText } from '../../systems/miniMissions/conditioning';
import { formerClubStart } from '../../systems/miniMissions/conversion';
import { discoveryUpgrade, potentialStars } from '../../systems/potential';
import { MINI_MISSIONS, type MiniMissionDiscovery } from '../../data/miniMissions';
import { captureMiniMissionAbandon, chooseCurfewTrait, confirmMiniMission, reviewMiniMission } from '../../systems/miniMissionCommit';
import { curfewLabels, curfewSwapProblem } from '../../systems/miniMissions/curfew';
import { findMiniMission, miniMissionView, type MiniMissionAction, type MiniMissionView } from '../../systems/miniMissions/view';
import { fmtMoney } from '../../utils/money';
import { activeScreen, button, closeScreen, dialogOpen, el, openScreen } from '../dom';
import { curfewOmissionButton, lessonProgress, miniMissionCount, miniMissionForecast, miniMissionOwner, miniMissionPending, miniMissionTime, type MiniMissionOrigin } from '../miniMission';
import { confirmDialog } from '../parts';
import { openDrillsScreen } from './drills';
import { openLineupScreen } from './lineup';
import { benchXp, curfewComparison, miniDates, miniHeader, miniPerson } from './miniMissionParts';
import { openPlayerPage } from './player';
import './miniMission.css';

export { showMiniMissionOffer } from './miniMissionOffer';

// Story-specific pickers join this table when their owner can save a choice.
// A pending choice never turns into a button without a working destination.
interface Destination { label: string; open: (key: string, from: MiniMissionOrigin) => void }
const destinations: Partial<Record<MiniMissionAction, Destination>> = {
  swap:{label:'Open Swap', open:(runKey,from) => openLineupScreen({runKey,from})},
  captain:{label:'Choose captain', open:(runKey,from) => openLineupScreen({runKey,from,captain:true})},
  drills:{label:'Open Drills', open:(key,from) => openDrillsScreen(() => openMiniMissionDetail(key,from), 'pauseItThereGaz', 'Mission')},
};

function discoveryBars(s: GameState, d: MiniMissionDiscovery) {
  const roleAward = miniMissionMember(s,d.playerId)?.learnedCentre;
  const before = roleAward && (roleAward.season < d.season || roleAward.season === d.season && roleAward.week < d.week)
    ? {...d.before,learnedCentre:roleAward} : d.before;
  const after = {...before, ...discoveryUpgrade(before)!};
  const role = LINEUP_SLOTS[d.slot];
  const stars = (value: number) => String(value).replace('.5','½');
  const change = (a: number,b: number) => `${stars(a)} → ${stars(b)}`;
  const bar = (a: number,b: number) => {
    const cell = el('span',{class:'nrl-mini-bar',text:`${+a.toFixed(2)} → ${+b.toFixed(2)}`});
    cell.style.setProperty('--before',`${a}%`);
    cell.style.setProperty('--after',`${b}%`);
    return cell;
  };
  const grid = el('div',{class:'nrl-mini-bars'}, ...['Stat','Ability','Ceiling'].map(text => el('strong',{text})));
  for (const key of shownStats(before.position)) {
    const label = key === 'hoopsIQ' ? activePack().vocab.iqStat : positionLabel(key);
    grid.append(el('span',{text:label}),bar(before.stats[key],after.stats[key]),bar(before.ceilings[key]!,after.ceilings[key]!));
  }
  return el('section',{class:'nrl-mini-panel',attrs:{'data-mini-discovery':d.playerId}},
    el('strong',{class:'nrl-mini-reward', text:`${positionLabel(role)} ${effectiveRating(before,role)} → ${effectiveRating(after,role)} · Potential ${change(potentialStars(before),potentialStars(after))} ★`}),
    el('span',{text:`Ability ${change(playerStars(before),playerStars(after))} ★ · Permanent gains`}),grid);
}

function missionLog(v: MiniMissionView) {
  return el('section', {class:'nrl-mini-panel'}, el('h3',{text:'Mission log'}),
    ...v.log.slice().reverse().map(entry => {
      const label = entry.proof === 'pause' ? 'Paused' : entry.proof === 'miss' ? 'Missed' : 'Counted ✓';
      return el('div',{class:'nrl-mini-fact', attrs:{'data-mini-log':entry.key}},
        el('strong',{text:`${entry.stamp} · ${label}`}), el('p',{text:entry.reason}));
    }),
    ...(!v.log.length ? [el('p',{text:'No steps settled yet.'})] : []));
}

const club: MiniMissionOrigin = { label:'Club', back:closeScreen };
export function openMiniMissionDetail(key: string, from: MiniMissionOrigin = club) {
  const owns = miniMissionOwner();
  const opening = findMiniMission(getState(),key);
  if (!opening || miniMissionPending()) return;
  const sheet = el('div', {class:'nrl-screen nrl-mini-detail', attrs:{'data-mini-detail':key, tabindex:'-1'}});
  const current = () => owns() && activeScreen() === sheet;
  const firstLook = opening.phase !== 'active' && !opening.reviewed;
  const reviewed = !firstLook || reviewMiniMission(key);
  if (!owns()) return;
  const back = () => {
    if (!current()) return;
    from.back();
    if (from === club) {
      // Back on the grounds: SEASON's tab, where the mission lives (#1378), else PLAY WEEK.
      (document.querySelector<HTMLElement>('[data-screen="events"]') ?? document.querySelector<HTMLElement>('[data-hud="advance"]'))?.focus();
    }
  };
  const escape = (e: KeyboardEvent) => { if (e.key === 'Escape' && !dialogOpen()) back(); };
  const notice = el('p',{class:'nrl-mini-alert', attrs:{role:'status'},
    text:reviewed ? '' : 'Couldn’t save the review. The result will stay on the grounds.'});
  let ending = false;

  function askEnd(v: MiniMissionView, returnFocus: HTMLElement) {
    if (!current()) return;
    const captured = captureMiniMissionAbandon(key);
    if (!captured.ok) { notice.textContent = captured.message; return; }
    const cost = v.run.terms.kind === 'rivalUnsettled'
      ? `${v.people[0].name} stays signed. The ${fmtMoney(v.cost)} fee stays spent. He loses the centre reward.`
      : v.run.terms.kind === 'specialistCoach' ? `The ${fmtMoney(v.cost)} stays spent. He keeps the paid Workhorse level and ordinary XP. No further upgrade or Stamina bonus.`
      : v.run.terms.kind === 'missedCurfew' ? 'The ruling stands. Any voluntary omission ends and he keeps his trait.'
      : v.run.terms.kind === 'unhappyTalk' ? 'You lose the ability and potential boost. Ordinary XP stays.' : v.cost ? `The ${fmtMoney(v.cost)} paid stays spent.` : 'Your ordinary gains stay with the club.';
    confirmDialog({ returnFocus, title:`End ${v.title}?`, line:`This stops the mission at ${miniMissionCount(v)}. ${cost}`,
      cancel:'Keep going', confirm:'End mission', destructive:true, onConfirm:() => {
        if (!current()) return;
        // Confirm installs one new state. Only that exact write in the same
        // slot and namespace can carry a waiting Last match report forward.
        const ownsResult = miniMissionOwner(stateInstallation() + 1);
        ending = true;
        const result = confirmMiniMission(captured.preview);
        ending = false;
        if (result.ok) {
          if (activeScreen() !== sheet) return;
          if (getState() !== result.state || !ownsResult()) { closeScreen(); return; }
          from.afterEnd?.(ownsResult);
          openMiniMissionDetail(key,from);
        } else notice.textContent = result.message;
      } });
  }

  function render() {
    if (!current()) {
      if (!ending && activeScreen() === sheet) closeScreen();
      return;
    }
    const s = getState();
    const run = findMiniMission(s,key);
    if (!run || miniMissionPending()) { closeScreen(); return; }
    const v = miniMissionView(s,run);
    const active = run.phase === 'active';
    const destination = v.action && destinations[v.action];
    const go = destination ? button(destination.label, () => {
      if (current()) destination.open(key,from);
    }, {class:'nrl-btn-primary'}) : undefined;
    if (go) go.setAttribute(`data-mini-${v.action}`,'');
    const status = el('section', {class:'nrl-mini-panel nrl-mini-progress'},
      el('div',{class:'nrl-mini-title'},
        el('strong',{text:run.terms.kind === 'specialistCoach' ? `${miniMissionCount(v)} bench games`
          : v.unit === 'training' ? lessonProgress(v) : `${miniMissionCount(v)} earned`, attrs:{'data-mini-earned':''}}),
        el('span',{text:v.status, attrs:{'data-mini-status':v.status}})),
      el('p',{class:'nrl-mini-next', text:v.next, attrs:{'data-mini-next':''}}));
    if (active) {
      const omit = curfewOmissionButton(v);
      if (omit) status.append(omit);
      status.append(el('p',{text:`${miniMissionTime(v)} · ${v.deadline}`}),
        ...(v.blocked ? [el('p',{text:v.instruction})] : [el('p',{text:miniMissionForecast(v), attrs:{'data-mini-forecast':''}})]),
        ...(v.comparison ? [el('p',{text:v.comparison})] : []),
        ...(v.checks ? [el('p',{text:v.checks.join(' · ')})] : []),
        ...(v.lostValue ? [el('p',{class:'nrl-mini-alert',text:`At risk · ${v.lostValue}`})]
          : v.reward ? [el('p',{class:'nrl-mini-reward',text:v.reward})] : []));
    } else {
      if (v.choice?.kind === 'curfew' && run.terms.kind === 'missedCurfew') {
        const {from,to} = curfewLabels(run.terms);
        const problem = curfewSwapProblem(s,run.terms);
        const action = (pick: 'keep' | 'swap',label: string) => {
          const option = button(label,() => {
            if (!option.isConnected || !current()) return;
            notice.textContent = chooseCurfewTrait(key,pick) ?? '';
            if (notice.textContent) notice.scrollIntoView({block:'nearest'});
          },{class:'nrl-btn-outline'});
          option.setAttribute('data-mini-curfew',pick);
          return option;
        };
        const swap = action('swap',`Swap for ${to}`);
        swap.disabled = !!problem;
        status.append(curfewComparison(run.terms),el('p',{text:`Advance without choosing to keep ${from}.`}),
          action('keep',`Keep ${from}`),swap);
        if (problem) status.append(el('p',{class:'nrl-mini-alert',text:problem}));
      } else if (v.choice) status.append(el('p',{text:v.deadline}),el('p',{text:run.reason}));
      status.append(el('p',{text:`Season ${run.terms.season} · Week ${v.closedWeek}`}));
      if (firstLook && run.phase === 'complete') {
        status.append(el('p',{class:'nrl-mini-reward', attrs:{'data-mini-reveal':''},
          text:`Final step · ${miniMissionCount(v,v.earned-1)} → ${miniMissionCount(v)}`}));
      }
    }
    if (run.terms.kind === 'specialistCoach') {
      const p = v.people[0].player;
      if (active && p) status.append(benchXp(conditioningPrice(s,p,p)));
      const receipt = s.miniMissions.conditioning?.find(c => c.runKey === key);
      if (receipt) {
        const {before,after,text} = conditioningStamina(receipt);
        const bar = el('span',{class:'nrl-mini-bar',text,attrs:{'data-mini-stamina':p?.id ?? receipt.player.id}});
        bar.style.setProperty('--before',`${before}%`);
        bar.style.setProperty('--after',`${after}%`);
        status.append(bar,el('p',{text:conditioningTrainingText(receipt),attrs:{'data-conditioning-training':''}}));
      }
      if (run.phase === 'ended') status.append(el('p',{text:'The paid Workhorse level and ordinary XP stay. No conditioning bonus.'}));
    }
    if (run.curfew) {
      const c = run.curfew;
      const text = c.ruling === 'mouthguard' ? 'Quiet Mouthguard · No ban'
        : c.servedAt === 'replaced' ? 'Curfew ban replaced by another suspension'
        : c.servedAt ? 'Curfew ban served' : 'One-match curfew ban';
      status.append(el('p',{text,attrs:{'data-mini-ruling':''}}));
      const p = c.replacement;
      if (p) status.append(el('p',{attrs:{'data-mini-replacement':p.id},
        text:`${p.name} covered ${positionWord(LINEUP_SLOTS[c.slot])} for ${v.people[0].name} · ${p.points} points · ${p.rebounds} rebounds · ${p.assists} assists`}));
    }
    const first = formerClubStart(s,run);
    if (first) status.append(el('p',{text:first,attrs:{'data-mini-old-club':''}}));
    const people = el('div',{class:'nrl-mini-people'}, ...v.people.map(p => {
      const inspect = p.player ? () => {
        const player = getState().squad.find(player => player.id === p.id);
        if (current() && player) openPlayerPage(player, {kind:'squad'});
      } : undefined;
      return miniPerson(s,p,p.player,p.player ? active ? p.position : 'View player' : 'Left the club',inspect);
    }));
    const talent = s.miniMissions.discoveries?.find(d => d.runKey === key);
    const plan = el('div',{class:'nrl-mini-stack'}, status, ...(talent ? [discoveryBars(s,talent)] : []), people,
      el('section',{class:'nrl-mini-panel'}, el('p',{text:v.goal}),
        el('p',{text:v.cost ? `${fmtMoney(v.cost)} paid` : 'No cash paid', attrs:{'data-mini-cost':''}}),
        el('div',{class:'nrl-mini-steps'}, ...v.steps.map((label,i) =>
          el('span',{ text:`${i < v.earned ? '✓' : '○'} ${label}`, attrs:{'data-mini-step':i < v.earned ? 'done' : 'open'} })))));
    const record = el('div',{class:'nrl-mini-stack'}, ...(v.dates.length ? [miniDates(s,v.dates,v.unit)] : []), missionLog(v));
    if (active) {
      const end = button('End mission', () => askEnd(v, end), {class:'nrl-btn-outline'});
      end.setAttribute('data-mini-end','');
      record.append(end);
    }
    const others = s.miniMissions.results.filter(r => r.terms.runKey !== key);
    if (others.length) record.append(el('section', {class:'nrl-mini-panel'}, el('h3',{text:'Other results'}),
      ...others.map(r => {
        const label = `S${r.terms.season} · ${MINI_MISSIONS[r.terms.kind].title} · ${r.phase === 'complete' ? 'Complete' : 'Ended'}`;
        const entry = button(label, () => { if (current()) openMiniMissionDetail(r.terms.runKey,from); }, {class:'nrl-btn-outline'});
        entry.setAttribute('data-mini-result', r.terms.runKey);
        return entry;
      })));
    const scroll = sheet.querySelector('.nrl-mini-scroll')?.scrollTop;
    const body = el('div',{class:'nrl-mini-scroll'},notice,el('div',{class:'nrl-mini-grid'},plan,record));
    sheet.replaceChildren(miniHeader(v.title,from.label,back,go),body);
    if (scroll) body.scrollTop = scroll;
  }
  const off = bus.on('state:changed',render);
  openScreen(sheet, () => { off(); document.removeEventListener('keydown',escape); }, 'squad');
  document.addEventListener('keydown',escape);
  render();
  sheet.focus({preventScroll:true});
  return sheet;
}
