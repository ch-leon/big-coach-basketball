// src/match/hoops/view/backPage.ts — a page of newsprint: the Monday back page as it is drawn
// on the lab's full-time card and in the club's match report. The words are words/report.ts's.
import { el } from '../../../ui/dom';

/** The report as it is read: a headline and a few sentences. */
export interface Printed {
  headline: string;
  story: readonly string[];
  /** The masthead, when it is not the back page. */
  mast?: string;
}

export const backPageEl = (page: Printed): HTMLElement =>
  el(
    'article',
    { class: 'hr-page' },
    el('div', { class: 'hr-mast', text: page.mast ?? 'The Monday Back Page' }),
    el('h3', { class: 'hr-head', text: page.headline }),
    ...page.story.map((text) => el('p', { text })),
  );

export const BACK_PAGE_CSS = `
.hr-page { margin-top: 4px; padding: 8px 12px 10px; border-radius: 3px; background: #f3ead6; color: #1d1a22; }
.hr-mast { padding-bottom: 3px; border-bottom: 3px double #1d1a22; font: 700 12px/1.3 Georgia, serif; text-align: center; }
.hr-page .hr-head { margin: 6px 0 4px; color: #1d1a22; font: 900 25px/1.05 'Arial Black', Impact, sans-serif; letter-spacing: -0.02em; text-transform: uppercase; overflow-wrap: anywhere; }
.hr-page p { margin: 4px 0 0; font: 14px/1.4 Georgia, serif; }
.hr-page p:nth-of-type(1) { font-weight: 700; }`;
