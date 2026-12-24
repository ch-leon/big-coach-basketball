// src/match/hoops/view/reportTab.ts — the Monday back page on the full-time card: the report
// of words/report.ts, laid out as a page of newsprint.
import { el } from '../../../ui/dom';
import { backPage } from '../words/report';
import type { CardTab, FullTime } from './cardTab';

/** The report on a finished match. */
export const reportOf = ({ snap, events, lines, best, about }: FullTime): ReturnType<typeof backPage> =>
  backPage({ events, men: snap.men, teams: snap.teams, score: snap.score, periods: snap.periods, quarters: snap.clock.quarters, lines, best, ratings: about.ratings }, about.issue);

export const reportTab: CardTab = {
  label: 'Paper',
  draw: (ft) => {
    const r = reportOf(ft);
    return el(
      'article',
      { class: 'hr-page' },
      el('div', { class: 'hr-mast', text: 'The Monday Back Page' }),
      el('h3', { class: 'hr-head', text: r.headline.text }),
      ...r.story.map((s) => el('p', { text: s.text })),
    );
  },
  css: `
.hr-page { margin-top: 4px; padding: 8px 12px 10px; border-radius: 3px; background: #f3ead6; color: #1d1a22; }
.hr-mast { padding-bottom: 3px; border-bottom: 3px double #1d1a22; font: 700 12px/1.3 Georgia, serif; text-align: center; }
.hr-page .hr-head { margin: 6px 0 4px; color: #1d1a22; font: 900 25px/1.05 'Arial Black', Impact, sans-serif; letter-spacing: -0.02em; text-transform: uppercase; overflow-wrap: anywhere; }
.hr-page p { margin: 4px 0 0; font: 14px/1.4 Georgia, serif; }
.hr-page p:nth-of-type(1) { font-weight: 700; }`,
};
