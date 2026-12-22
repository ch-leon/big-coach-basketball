import { reapersPark } from '../../art/reapersPark';
import { facilityArt } from '../../art/grounds/facilities';
import { encodeCanvas, portraitDataUrl } from '../../art/portrait';
import { kitFromColors } from '../../art/match/kit';
import type { Player } from '../../core/state';
import { FACILITY_CATALOG, type FacilityDefId } from '../../data/facility';
import { PLAY_LIST } from '../../data/plays';
import { TRAITS, headlineTrait } from '../../data/traits';
import { CALL_LABEL } from '../../match/league/calls';
import { PRESET_LABEL } from '../../match/league/presets';
import { chooseDay, FINALS_DAYS, type Decision, type Prologue } from '../../prologue/session';
import { REAPERS, RADIO, reapersWeek, type ReapersWeek } from '../../prologue/week';
import { POSITION_SHORT } from '../../systems/lineup';
import { coachLine, EVENT_COMMENTS, EVENT_MOODS } from '../coachVoice';
import type { CoachMood } from '../../art/coachFace';
import { el } from '../dom';
import { ENTRY_CSS, type ProloguePage, titleButton } from './entry';
import { showEnding } from './ending';
import { WEEK_CSS } from './weekStyle';

const CLUB_KIT = kitFromColors(REAPERS.colors, REAPERS.id);
const GROUNDS: [FacilityDefId,string][] = [
  ['grandstand', 'The hill sold out on Monday. More seats mean a bigger gate.'],
  ['academy', 'Our junior coach reckons Angus Rewiti is ready for the big stage.'],
  ['medicalBay', 'The physio’s got Ken on the table. A fit halfback changes the whole week.'],
  ['coachsOffice', 'The coaches have unlocked the full set of match calls. See the playbook.'],
  ['trainingPaddock', 'The attack coach runs the last session here on Friday.'],
  ['videoRoom', 'The analyst has every Southport set on tape. Even the ugly ones.'],
  ['teamGym', 'The strength coach has the props in here before sunrise.'],
];
const TABS = ['Grounds', 'Squad', 'Playbook'] as const;
type Tab = typeof TABS[number];
let park: string | undefined;
const lots = new Map<FacilityDefId, string>();

function heading(text: string) { return el('h2', {text}); }
function caption(text: string) { return el('div', {class:'gf-tag', text}); }
function line(text: string) { return el('p', {text}); }
function portrait(player: Player) {
  return el('img', {class:'gf-portrait', attrs:{src:portraitDataUrl(player, CLUB_KIT), alt:''}});
}
function playerLine(p: Player, note = '') {
  const star = headlineTrait(p.position, p.traits);
  return el('div', {class:'gf-person'}, portrait(p), el('div', {},
    el('b', {text:p.name}), el('small', {class:'gf-caption', text:
      [POSITION_SHORT[p.position], star ? TRAITS[star.id].name : '', note].filter(Boolean).join(' · ')})));
}

function explore(tab: Tab, body: HTMLElement, week: ReapersWeek, day: number) {
  if (tab === 'Grounds') {
    body.append(heading('Reapers Park'), caption('Premier League  /  Level 3 facilities'));
    for (const [id, desc] of GROUNDS) {
      if (!lots.has(id)) lots.set(id, encodeCanvas(facilityArt(id, 3).buf));
      body.append(el('div', {class:'gf-base-link'},
        el('img', {attrs:{src:lots.get(id)!, alt:''}}),
        el('div', {}, el('b', {text:FACILITY_CATALOG[id].name}), line(desc))));
    }
  } else if (tab === 'Squad') {
    body.append(heading(day === 5 ? 'Saturday’s nine' : 'Selection board'));
    if (day < 2) body.append(playerLine(week.ken, 'Fitness test pending'));
    else if (!week.passed) body.append(playerLine(week.ken, week.rested ? 'Rested' : 'Failed fitness test'));
    if (day < 3) body.append(playerLine(week.junior, 'Academy prospect'));
    body.append(caption('Starting nine'), el('div', {class:'gf-squad'}, ...week.nine.map(p =>
      playerLine(p, [p === week.kicker ? 'Kicker' : '', p === week.wing ? 'Captain' : '',
        p === week.half ? week.energy + '% fit' : ''].filter(Boolean).join(' · ')))),
    caption('Bench'), el('div', {class:'gf-squad'}, ...week.bench.map(p => playerLine(p))));
    if (day > 0) body.append(caption('This week'), line(week.radio.outcome),
      line(`Squad morale ${week.radio.morale} · Reputation ${week.radio.reputation} · Board patience ${week.radio.patience}/3`));
    if (day > 3) body.append(line(week.matchUp));
    if (day === 5) body.append(line(week.drill.play.name + ' · ' + week.drill.when));
  } else {
    body.append(heading('The playbook'));
    const rehearsed = day === 5 ? week.drill.play : undefined;
    if (rehearsed) {
      body.append(el('div', {attrs:{'data-nrl-gf-rehearsed':rehearsed.id}},
        el('b', {class:'gf-comment', text:rehearsed.name + '  ✓ Rehearsed'}),
        line(week.drill.when), line(rehearsed.blurb)));
    }
    body.append(caption('Coach’s Office  /  Level 3'),
      line(week.calls.map(c => CALL_LABEL[c]).join(' · ')), caption('Attack coach  /  Set plays'));
    for (const play of PLAY_LIST) {
      if (play.id !== rehearsed?.id) body.append(el('div', {}, el('b', {text:play.name}), line(play.blurb)));
    }
  }
}

interface Pick {
  label: string;
  note: string;
  player?: Player;
}
interface Briefing {
  title: string;
  story: string;
  mick: string;
  mood: CoachMood;
  options: [Pick, Pick];
}

function briefing(day: number, w: ReapersWeek): Briefing {
  switch (day) {
    case 0: return {
      title:RADIO.title, story:RADIO.text, mick:EVENT_COMMENTS.pressSpray!, mood:EVENT_MOODS.pressSpray!,
      options:[
        {label:RADIO.choices[0]!.label, note:'Fans love it. +2 reputation.'},
        {label:RADIO.choices[1]!.label, note:'Squad morale +7. Might upset the board.'},
      ],
    };
    case 1: return {
      title:'Ken’s pulled up sore',
      story:`Our halfback ${w.ken.name} has a tight calf. The physio gives him two chances in three of getting through a fitness test.`,
      mick:`If he misses out, ${w.cover.name} runs the show and ${w.link.name} kicks.`, mood:'worried',
      options:[
        {label:'Try to get him fit', note:'Ken starts at 74% if cleared. More injury risk.', player:w.ken},
        {label:'Rest Ken', note:'Give Deakin the week at halfback. Fresh legs.', player:w.cover},
      ],
    };
    case 2: return {
      title:'A debut in the final?',
      story:`The Academy’s ${w.junior.name} has stopped everything at training. He wants the centre spot outside ${w.link.name}.`,
      mick:`First game in front of a full house. His mum’s already asked for twelve tickets.`, mood:'pleased',
      options:[
        {label:w.junior.name, note:'Young Gun · Brick Wall in defence.', player:w.junior},
        {label:w.senior.name, note:'Experienced cover · Jets in space.', player:w.senior},
      ],
    };
    case 3: return {
      title:'A gap on the wing',
      story:`The analyst’s found it. Southport squeeze in and leave ${w.marker.name} on his own. He’s got ${w.marker.stats.speed} speed. Our skipper’s got ${w.wing.stats.speed}.`,
      mick:`${w.half.name} wants to know which way we’re going.`, mood:'straight',
      options:[
        {label:'Go wide', note:`Expansive · Give ${w.wing.name} room to burn him.`, player:w.wing},
        {label:'Keep it tight', note:`Tight · Use ${w.prop.name} to draw him in first.`, player:w.prop},
      ],
    };
    default: {
      const pick = (i: Decision) => {
        const play = w.drills[i]!.play;
        return { label:play.short, note:({
          'second-man':'Out the back to our centre. One extra pass under pressure.',
          'cut-out-winger':'Straight to the wing. Watch the intercept.',
          'inside-ball':'Turn the prop inside. He could get wrapped up.',
          'block-play':'Sell the decoy. Get the timing wrong and we waste a tackle.',
        } as Record<string,string>)[play.id]! };
      };
      return {
        title:'One last session',
        story:`The attack coach has two moves for our ${PRESET_LABEL[w.plan.attack]} plan. ${w.matchUp}`,
        mick:`${w.half.name} will call it. Pick one and we’ll run it till the lights go out.`, mood:'straight',
        options:[pick(0), pick(1)],
      };
    }
  }
}

function report(day: number, w: ReapersWeek): HTMLElement[] {
  const outcome = (text: string) => el('div', {class:'gf-comment', text});
  switch (day) {
    case 0: return [heading(w.radio.morale > 50 ? 'The sheds love it' : 'A snag well spent'),
      line(w.radio.outcome), ...(w.radio.followUp ? [line(w.radio.followUp)] : []),
      outcome(w.radio.morale > 50 ? 'Squad morale +7' + (w.radio.patience === 1 ? '  ·  Patience −1' : '')
        : 'Club reputation +2'), coachLine('Southport won’t forget that on Saturday.')];
    case 1: return [
      heading(w.passed ? 'Ken’s cleared' : w.rested ? 'Ken gets a rest' : 'The calf’s no good'),
      playerLine(w.half, w.energy + '% fit'), outcome(w.kicker.name + ' to kick goals'),
      coachLine(w.passed ? 'He can start. Keep an eye on those legs.' : 'Deakin’s got the seven. Ken’s up in the box with me.', { mood:w.passed ? 'pleased' : w.rested ? 'straight' : 'worried' })];
    case 2: return [heading(w.centre === w.junior ? 'Get those tickets' : 'Experience wins out'),
      playerLine(w.centre, 'Starting centre'),
      line(`${w.centre.name} lines up between ${w.link.name} and ${w.wing.name}.`),
      coachLine(w.centre === w.junior ? 'We’ve given him his first jersey. He won’t take it off.' : 'Hunter’s been here before. The kid’ll get his turn.', { mood:w.centre === w.junior ? 'pleased' : 'straight' })];
    case 3: return [heading(PRESET_LABEL[w.plan.attack] + ' attack'), line(w.matchUp),
      coachLine('I’ll have the numbers at half-time. We can change it then.')];
    default: return [heading(w.drill.play.name), outcome('Rehearsed  ✓  Left edge'),
      line(w.drill.roles.map(r => r.name + ' · ' + r.job).join('  /  ')),
      line(w.drill.when), coachLine('Look for the call on Saturday. The other mob get a say too.')];
  }
}

function teamTalk(w: ReapersWeek): HTMLElement[] {
  const kicks = w.kicker === w.half ? ' and takes the kicks' : `. ${w.kicker.name} kicks`;
  return [heading('Grand Final night'), caption('Redcliffe v Southport  /  Nines'),
    line(`${w.half.name} starts at ${w.energy}%${kicks}. ${w.centre.name} at centre.`),
    line(`${PRESET_LABEL[w.plan.attack]} attack · ${w.drill.play.name}. ${w.matchUp}`),
    coachLine('Have a look at the nine if you want. They’ve been waiting all week for this.', { mood:'pleased' })];
}

export function showWeek(page: ProloguePage, run: Prologue, showResult = false, tab?: Tab): void {
  if (!page.current()) return;
  if (run.result) return showEnding(page,run);
  const {main} = page;
  const w = reapersWeek(run);
  const day = run.choices.length - (showResult ? 1 : 0);
  const dayName = FINALS_DAYS[day] ?? 'Saturday';
  park ??= encodeCanvas(reapersPark());
  const base = el('section', {class:'gf-base'},
    el('img', {attrs:{src:park, alt:'Reapers Park at the open training session'}}),
    el('div', {class:'gf-kicker', text:'Premier League  /  Grand Final Week'}),
    heading(REAPERS.name),
    el('div', {class:'gf-board'},
      el('div', {class:'gf-kicker', text:'Board patience  ' + w.radio.patience + ' / 3'}),
      line('“Win the premiership. Anything less and we’re going in a different direction.”')));
  const nav = el('nav', {class:'gf-explore', attrs:{'aria-label':'Explore the club'}});
  for (const name of TABS) {
    const button = titleButton(name, 'data-nrl-gf-' + name.toLowerCase(), () => {
      if (page.current()) showWeek(page, run, showResult, tab === name ? undefined : name);
    });
    button.setAttribute('aria-pressed', String(name === tab));
    nav.append(button);
  }
  base.append(nav);
  const story = el('div', {class:'gf-story', attrs:{'aria-live':'polite','data-nrl-gf-day':String(day)}});
  const error = el('p', {class:'gf-error', attrs:{role:'alert'}});
  const desk = el('section', {class:'gf-desk'},
    el('div', {class:'gf-bar'}, caption(dayName),
      el('div', {class:'gf-dates',attrs:{'aria-hidden':'true'}},
        ...Array.from({length:6}, (_,i) => el('i',{class:i < day ? 'gf-past' : i === day ? 'gf-now' : ''}))),
      titleButton('Save & exit', 'data-nrl-back', page.leave)),
    story, error);
  if (tab) {
    explore(tab, story, w, run.choices.length);
    desk.append(titleButton('‹ Back to Mick', 'data-nrl-gf-return', () => showWeek(page,run,showResult), true));
  } else if (showResult) {
    story.append(...report(day, w));
    desk.append(titleButton((FINALS_DAYS[day+1] ?? 'Team sheet') + ' ▸', 'data-nrl-gf-next', () => showWeek(page,run), true));
  } else if (day === 5) {
    story.append(...teamTalk(w));
    const go = titleButton(run.parked ? 'Resume Grand Final ▸' : 'Play Grand Final ▸', 'data-nrl-gf-kickoff', () => {
      if (go.disabled || !page.current()) return;
      go.disabled = true;
      go.textContent = 'Under the lights…';
      void import('./final').then(({showGrandFinal}) => {
        if (!page.current() || !go.isConnected) return;
        showGrandFinal(page,run, message => {
          error.textContent = message;
          go.disabled = false;
          go.textContent = 'Retry Grand Final ▸';
        });
      }).catch(() => {
        error.textContent = 'Couldn’t load the ground. Check your connection and try again.';
        go.disabled = false;
        go.textContent = 'Retry Grand Final ▸';
      });
    }, true);
    desk.append(go);
  } else {
    const scene = briefing(day, w);
    story.append(heading(scene.title), line(scene.story), coachLine(scene.mick, { mood:scene.mood }));
    const options = el('div', {class:'gf-picks'});
    for (const i of [0, 1] as const) {
      const pick = scene.options[i];
      const confirm = () => {
        if (!page.current()) return;
        const next = chooseDay(run, i);
        if (next.ok) showWeek(page, next.run, true);
        else error.textContent = next.message;
      };
      const button = titleButton('', 'data-nrl-gf-choice-' + i, confirm);
      if (!day) button.setAttribute('data-nrl-radio-' + i, '');
      if (pick.player) button.append(portrait(pick.player));
      button.append(el('span',{text:pick.label + '\u00a0▸'}), el('small',{text:pick.note}));
      options.append(button);
    }
    story.append(options);
  }
  main.className = 'nrl-title-main gf-entry gf-week';
  main.replaceChildren(el('style',{text:ENTRY_CSS + WEEK_CSS}),base,desk);
}
