// An invitation stays in the Decisions dialog. Back restores the original
// options, including an advance that was waiting on the ordinary replies.
import { positionWord } from '../../data/player';
import { bus } from '../../core/events';
import { importsIn, IMPORT_SPOTS } from '../../data/imports';
import { getState, type GameState } from '../../core/state';
import { MINI_MISSIONS, type MiniMissionPerson, type MiniMissionTerms } from '../../data/miniMissions';
import { lessonXp, xpText } from '../../systems/training';
import { ROMAN, TRAITS } from '../../data/traits';
import { captureMiniMissionPreview, confirmMiniMission } from '../../systems/miniMissionCommit';
import { centreGainText, centreUpgrade } from '../../systems/miniMissions/conversion';
import { curfewLabels } from '../../systems/miniMissions/curfew';
import { miniMissionRoster } from '../../systems/miniMissions/participants';
import { currentMiniMissionPeople, miniMissionGoal, miniMissionView } from '../../systems/miniMissions/view';
import type { MiniMissionPreview } from '../../systems/miniMissions/preview';
import { effectiveRating, LINEUP_SLOTS, playerFit } from '../../systems/lineup';
import { fmtMoney } from '../../utils/money';
import { button, closeModal, el, onDialogChange } from '../dom';
import { miniMissionOwner } from '../miniMission';
import { benchXp, curfewComparison, miniDates, miniHeader, miniPerson } from './miniMissionParts';

function optionLabel(s: GameState, t: MiniMissionTerms) {
  if (t.kind === 'missedCurfew') {
    const {from,to} = curfewLabels(t);
    return `${t.people[0].name} · ${from} → ${to}`;
  }
  if (t.kind === 'rivalUnsettled') {
    const teacher = s.squad.find(p => p.id === t.people[1].id);
    if (teacher) return `${teacher.name} ${effectiveRating(teacher,'C')}`;
  }
  if (t.kind === 'veteranMentor') {
    const p = s.squad.find(p => p.id === t.people[1].id);
    if (p) return `${p.name} · ${TRAITS[t.skill].name} I · ${xpText(lessonXp(s,p))} XP/week`;
  }
  const detail = t.kind === 'veteranMentor' ? TRAITS[t.skill].name : '';
  return [...currentMiniMissionPeople(s,t).map(p => p.name), detail, t.cost ? fmtMoney(t.cost) : 'Free'].filter(Boolean).join(' · ');
}

function previewPeople(terms: MiniMissionTerms, people: MiniMissionPerson[], preview?: MiniMissionPreview) {
  const s = getState();
  return people.map((who,i) => {
    const quoted = preview?.people[i];
    const p = quoted?.before ?? miniMissionRoster(s, terms, i)?.find(p => p.id === who.id);
    const slot = preview?.starters.findIndex(p => p?.id === who.id) ?? -1;
    const current = slot >= 0 ? `Starting at ${LINEUP_SLOTS[slot]}` : preview?.bench.some(p => p.id === who.id) ? 'Bench'
      : terms.kind === 'rivalUnsettled' && i === 0 ? 'Joining' : preview ? 'Reserve' : undefined;
    const gear = quoted?.gear?.item.name;
    const after = quoted?.after;
    const change = after && p && after.morale !== p.morale ? `Morale ${p.morale} → ${after.morale}` : undefined;
    const rating = terms.kind === 'unhappyTalk' ? undefined : quoted && `Rated ${Math.round(quoted.rating)}`;
    const role = terms.kind === 'veteranMentor'
      ? i ? 'Pupil' : `Mentor · ${TRAITS[terms.skill].name} ${ROMAN[terms.teacherLevel]}` : undefined;
    const line = [role, current, p?.position, rating, gear, change].filter(Boolean).join(' · ');
    return miniPerson(s, who, p, line);
  });
}

export function showMiniMissionOffer(host: HTMLElement, eventId: string, returnToDecisions: () => void) {
  const owns = miniMissionOwner();
  const body = el('div',{class:'nrl-mini-offer', attrs:{'data-mini-preview':eventId}});
  host.replaceChildren(body);
  const current = () => body.isConnected && owns() && getState().miniMissions.invitation?.terms.eventId === eventId;
  let committing = false;
  const offState = bus.on('state:changed', () => {
    if (!committing && !current()) {
      dispose();
      if (body.isConnected) closeModal();
    }
  });
  const offDialog = onDialogChange(() => { if (!body.isConnected) dispose(); });
  const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') back(); };
  const dispose = () => { offState(); offDialog(); document.removeEventListener('keydown', escape); };
  const back = () => {
    if (!current()) return;
    dispose();
    returnToDecisions();
    host.querySelector<HTMLElement>('[data-mini-offer]')?.focus();
  };
  document.addEventListener('keydown', escape);
  function select(index: number) {
    if (!current()) return;
    const result = captureMiniMissionPreview(eventId, index);
    if (!current()) return;
    draw(index, result.ok ? result.preview : undefined, result.ok ? '' : result.message);
  }
  function draw(index: number, preview?: MiniMissionPreview, message = '') {
    const s = getState();
    const invitation = s.miniMissions.invitation!;
    const options = preview?.options ?? [invitation.terms, ...(invitation.alternatives ?? [])];
    const terms = options[index];
    const {title, unit} = MINI_MISSIONS[terms.kind];
    const notice = el('p',{class:'nrl-mini-alert', text:message, attrs:{role:'status'}});
    const go = preview ? button(terms.kind === 'unhappyTalk' ? 'Start mission' : `Start · ${preview.cost ? fmtMoney(preview.cost) : 'Free'}`, () => {
      if (!current() || !go?.isConnected) return;
      committing = true;
      const answer = confirmMiniMission(preview);
      committing = false;
      if (answer.ok) {
        dispose();
        if (body.isConnected && getState() === answer.state) returnToDecisions();
        return;
      }
      if (answer.reason === 'changed' && answer.preview.action === 'start') {
        draw(answer.preview.option, answer.preview, answer.message);
      } else {
        notice.textContent = answer.message;
        notice.scrollIntoView({block:'nearest'});
      }
    }, { class:'nrl-btn-primary' }) : undefined;
    go?.setAttribute('data-mini-confirm','');
    const choices = options.length > 1 ? options.map((option, i) => {
      const choice = button(optionLabel(s,option), () => select(i), {class:'nrl-btn-outline'});
      choice.setAttribute('aria-pressed', String(i === index));
      choice.setAttribute('data-mini-option', String(i));
      return choice;
    }) : [];
    const people = currentMiniMissionPeople(s,terms);
    const teachers = terms.kind === 'rivalUnsettled' && choices.length
      ? el('div',{attrs:{'data-mini-teachers':''}},el('h3',{text:`Choose 1 of ${choices.length} starters to teach centre`}),...choices) : null;
    const termsPanel = el('section',{class:'nrl-mini-panel'},
      ...(teachers ? [teachers] : []), el('p',{text:miniMissionGoal(terms,people)}),
      ...(teachers ? [] : choices), ...previewPeople(terms,people,preview));
    const details = el('section',{class:'nrl-mini-panel'});
    if (preview) {
      const view = miniMissionView(s, { phase:'active', terms, acceptedAt:s.competitions!.calendar!.elapsedIntervals, won:0, used:0, log:[] });
      if (terms.kind === 'specialistCoach' && preview.conditioning) {
        const {weekly,paid,finished,cover} = preview.conditioning;
        termsPanel.append(el('strong',{attrs:{'data-mini-sacrifice':''},text:cover}),benchXp(preview.conditioning),
          el('p',{text:'He can come on later. Starting or leaving him out uses a game. Forced absences pause the count.'}));
        details.append(el('h3',{text:`${fmtMoney(preview.cost)} once · ${fmtMoney(preview.balanceAfter)} left`}),
          el('p',{text:`Book the coach · Workhorse I now. Weekly XP ${xpText(weekly)} → ${xpText(paid)}. No bench commitment.`}),
          el('strong',{class:'nrl-mini-reward',text:`Start mission · Same booking plus Workhorse II on completion. ${xpText(finished)} XP per fit week and +6 Stamina.`}),
          el('strong',{attrs:{'data-mini-deadline':''},text:`By Week ${preview.dates[preview.dates.length-1].week} · ${preview.dates.length === 2
            ? 'Both games must count.' : 'One spare game.'} If it ends early he keeps Workhorse I.`}),
          miniDates(s,preview.dates,unit));
      } else if (terms.kind === 'missedCurfew' && preview.cover && preview.curfew) {
        const {slot, starter, reserve, short, fewer} = preview.cover;
        const cover = starter ? `${starter.name} covers ${LINEUP_SLOTS[slot]}.` : `No cover at ${LINEUP_SLOTS[slot]}.`;
        const bench = short ? 'The side starts short.' : reserve ? `${reserve.name} comes onto the bench.`
          : fewer ? 'One fewer substitute.' : 'The bench stays the same.';
        const ruling = preview.curfew.ruling === 'mouthguard'
          ? 'Quiet Mouthguard prevents the ban. Leaving him out is voluntary.'
          : 'One-match ban. It counts as his first step unless a trial or Cup game uses it first.';
        termsPanel.append(curfewComparison(terms),el('strong',{attrs:{'data-mini-sacrifice':''},text:`${cover} ${bench}`}));
        details.append(el('h3',{text:'Stand him down · No cash cost'}),
          el('strong',{text:ruling,attrs:{'data-mini-ruling':''}}),
          ...preview.immediate.map(effect => el('p',{text:effect.text})),
          el('strong',{attrs:{'data-mini-deadline':''},text:`By Week ${preview.dates[preview.dates.length-1].week} · Miss a step and it ends. Forced absences pause it.`}),
          el('p',{text:'Decide before the next advance after his start or he keeps his trait.'}),miniDates(s,preview.dates,unit));
      } else if (terms.kind === 'veteranMentor' && preview.lesson) {
        const {weeklyXp,totalXp,level,ordinaryLevel} = preview.lesson;
        const missed = ordinaryLevel > level ? ` Without lessons he’d reach level ${ordinaryLevel}.` : '';
        const name = people[1].name;
        details.append(el('h3',{text:`${fmtMoney(preview.cost)} now · ${fmtMoney(preview.balanceAfter)} left`}),
          el('strong',{attrs:{'data-mini-lesson-xp':''},text:`${name} gives up ${xpText(weeklyXp)} XP this week, ${xpText(totalXp)} XP over two at this rate.${missed}`}),
          el('p',{text:'Banked points, drills and match XP stay. The young group misses 20 base XP and the mentor misses +5 morale.'}),
          el('p',{class:'nrl-mini-reward',text:view.reward!}), miniDates(s,preview.dates,unit));
        if (invitation.otherMentors) termsPanel.prepend(el('p',{text:'Back to Decisions to change mentor.'}));
        if (choices.length) termsPanel.prepend(el('h3',{text:'Choose a pupil and skill'}));
      } else if (terms.kind === 'rivalUnsettled') {
        const {deal} = terms;
        const {renewal} = deal;
        const [recruit,teacher] = preview.people.map(p => p.before);
        const current = (position: 'C' | 'PF') => {
          const incumbent = preview.starters[LINEUP_SLOTS.indexOf(position)];
          return incumbent ? `${incumbent.name} ${effectiveRating(incumbent,position)}` : 'Open spot';
        };
        const fit = Math.round(100 * playerFit(recruit,'C'));
        termsPanel.prepend(el('strong',{class:'nrl-mini-reward',attrs:{'data-mini-centre-gain':''}},
          `${recruit.name} · Centre ${effectiveRating(recruit,'C')} → ${centreUpgrade(recruit).rating}`,el('br'),
          `Full fit · ${centreGainText(recruit)}`));
        termsPanel.append(el('strong',{attrs:{'data-mini-sacrifice':''},
          text:`Centre ${effectiveRating(recruit,'C')} · ${fit}% fit v ${current('C')}. Power forward ${effectiveRating(recruit,'PF')} v ${current('PF')}.`}),
          el('p',{text:`${teacher.name} only needs to start beside him once. An early start at centre uses a game. ${recruit.name} is still a ${positionWord(recruit.position)}. If you stop, he stays signed and the fee stays spent.`}));
        details.append(el('h3',{text:`Fee ${fmtMoney(preview.cost)} · ${fmtMoney(preview.balanceAfter)} left`}),
          ...(preview.cost === invitation.terms.cost ? [] : [el('p',{class:'nrl-mini-alert',text:`Mission fee updated from ${fmtMoney(invitation.terms.cost)}.`})]),
          el('strong',{attrs:{'data-mini-deal':''},text:`${fmtMoney(deal.salary)}/season through S${deal.endSeason}`}),
          ...(renewal ? [el('p',{text:`Renewal · ${fmtMoney(renewal.salary)}/season S${renewal.startSeason}–${renewal.endSeason}`})] : []),
          ...(recruit.import ? [el('p',{attrs:{'data-mini-import':''},text:`Import · takes spot ${importsIn(s.squad).length + 1} of ${IMPORT_SPOTS}`})] : []),
          ...preview.transfer!.map(row => el('p',{attrs:{'data-mini-cap':String(row.season)},
            text:`Cap S${row.season} · ${fmtMoney(row.before)} → ${fmtMoney(row.used)} of ${fmtMoney(row.cap)}`})),
          el('strong',{attrs:{'data-mini-deadline':''},text:`By Week ${preview.dates[preview.dates.length-1].week} · ${preview.dates.length === 3
            ? 'Only three games left. He must start all three.' : 'A second missed start ends it.'}`}),
          miniDates(s,preview.dates,unit));
      } else if (terms.kind === 'unhappyTalk') {
        const [kid,starter] = preview.people;
        const slot = view.spot?.kind === 'starter' ? view.spot.slot : terms.slot;
        const comparison = view.comparison ?? (view.occupantId === kid.before.id
          ? `${kid.before.name} is already starting at ${view.subject!.position}.`
          : `${kid.before.name} can fill the open ${LINEUP_SLOTS[slot]} spot.`);
        termsPanel.prepend(el('strong',{text:comparison,attrs:{'data-mini-sacrifice':''}}));
        if (view.occupantId !== starter.before.id || slot !== terms.slot)
          termsPanel.append(el('p',{text:`Regular at ${LINEUP_SLOTS[terms.slot]} · ${starter.before.name} ${starter.ratings[terms.slot]}`}));

        details.append(el('p',{class:'nrl-mini-reward',text:view.reward!}),
          el('p',{text:preview.dates.length === 3 ? 'No cash cost. Only three games left. He must start them all.'
            : 'No cash cost. A second missed start ends it. Injuries pause the count.'}),
          miniDates(s,preview.dates,unit));
      } else {
        if (view.reward) termsPanel.append(el('p',{class:'nrl-mini-reward', text:view.reward}));
        if (view.comparison) termsPanel.append(el('p',{text:view.comparison}));
        details.append(el('h3',{text:preview.cost ? `${fmtMoney(preview.cost)} now · ${fmtMoney(preview.balanceAfter)} left` : 'No cash cost'}),
          el('p',{text:view.instruction}),
          ...preview.immediate.map(effect => el('p',{text:effect.text})),
          miniDates(s,preview.dates,unit));
      }
    }
    body.replaceChildren(miniHeader(title, 'Back', back, go), notice,
      el('div', {class:'nrl-mini-grid'}, termsPanel, ...(preview ? [details] : [])));
    const scroll = host.closest('.nrl-modal-scroll');
    if (scroll) scroll.scrollTop = 0;
    body.querySelector<HTMLElement>('[data-mini-back]')?.focus({ preventScroll:true });
  }
  select(0);
}
