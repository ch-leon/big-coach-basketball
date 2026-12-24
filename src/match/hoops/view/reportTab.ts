// src/match/hoops/view/reportTab.ts — the Monday back page on the full-time card: the report
// of words/report.ts, laid out as a page of newsprint.
import { backPage } from '../words/report';
import { BACK_PAGE_CSS, backPageEl } from './backPage';
import type { CardTab, FullTime } from './cardTab';

/** The report on a finished match. */
export const reportOf = ({ snap, events, lines, best, about }: FullTime): ReturnType<typeof backPage> =>
  backPage({ events, men: snap.men, teams: snap.teams, score: snap.score, periods: snap.periods, quarters: snap.clock.quarters, lines, best, ratings: about.ratings }, about.issue);

export const reportTab: CardTab = {
  label: 'Paper',
  draw: (ft) => {
    const r = reportOf(ft);
    return backPageEl({ headline: r.headline.text, story: r.story.map((x) => x.text) });
  },
  css: BACK_PAGE_CSS,
};
