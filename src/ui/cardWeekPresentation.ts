import { portraitDataUrl, TRAINING_KIT } from '../art/portrait';
import type { GameState, Player, Position } from '../core/state';
import { holdsSeparateCopies, type CardKind } from '../data/cards';
import { cardFor } from '../data/rogueliteDeck';
import { ROMAN, TRAITS } from '../data/traits';
import type { CardFaceView } from '../systems/cardWeek';
import { POSITION_SHORT } from '../systems/lineup';
import { fmtMoney } from '../utils/money';
import { cardFace, type CardFact, type CardPrice, type CardView } from './cards';
import { button, el } from './dom';

// ── View model (pure) ─────────────────────────────────────────────────────────

/** "Replaces Sam Smith (release costs $4,000)", or null when he fits as things are. */
export function replacesLine(face: { player?: { replacesName?: string; releaseCost?: number } }): string | null {
  const p = face.player;
  if (!p?.replacesName) return null;
  return p.releaseCost ? `Replaces ${p.replacesName} (release costs ${fmtMoney(p.releaseCost)})` : `Replaces ${p.replacesName}`;
}

export interface CardTargetRow { playerId: string; name: string; position: Position; label: string; starter: boolean; suited: boolean }

/** The level a target holds and would reach: "Last Line I → II", or "Last Line new → I". */
export function traitStepLabel(traitName: string, current: number, level: number): string {
  return `${traitName} ${current ? ROMAN[current as 1 | 2 | 3] : 'new'} → ${ROMAN[level as 1 | 2 | 3]}`;
}

/** Who a targeted card can go to, starters first (in the nine's order), then the rest by name, each with his step ("Playmaker I → II"). */
export function cardTargetRows(state: GameState, face: CardFaceView): CardTargetRow[] {
  const def = cardFor(state, face.cardId);
  if (!def || !face.targets) return [];
  const starters = state.lineup.starters;
  const byId = new Map(state.squad.map((p) => [p.id, p]));
  const rows = face.targets.flatMap((t) => {
    const p = byId.get(t.playerId);
    if (!p) return [];
    const at = starters.indexOf(t.playerId);
    const label = 'label' in t ? t.label : def.kind === 'trait' ? traitStepLabel(TRAITS[def.trait].name, t.current, t.level) : '';
    return [{ row: { playerId: t.playerId, name: t.name, position: p.position, label, starter: 'starter' in t ? t.starter ?? at >= 0 : at >= 0, suited: 'suited' in t && t.suited }, at }];
  });
  if (def.kind !== 'booster') rows.sort((a, b) => (a.at < 0 ? 99 : a.at) - (b.at < 0 ? 99 : b.at) || a.row.name.localeCompare(b.row.name));
  return rows.map((r) => r.row);
}

/** One extra line on a face, with its look: plain, a number that helps, a cost, or a note. The words carry the meaning; the colour only repeats it. */
export interface FaceLine { text: string; tone: 'plain' | 'pos' | 'neg' | 'note' }

/**
 * The facts a face shows under its effect line, in order (#846 play-test: enough to
 * choose with). A man not yet here: the club's best there and the gap over him. The
 * dilemma: board patience before and after. A trait: what it does and whom it suits.
 * Staff: the job, the wage as paid at this level, any fee saved and an attack coach's
 * plays. A set play: what it is and any price saved (its name is the detail line).
 * Cash and decrees have none.
 */
type FaceFacts = Pick<CardFaceView, 'floor' | 'board' | 'trait' | 'staff' | 'play' | 'buildCost' | 'pairingLines' | 'specialist'>;

export function faceLines(face: FaceFacts): FaceLine[] {
  const out: FaceLine[] = [];
  if (face.specialist) {
    out.push({ text: face.specialist.strengths, tone: 'pos' },
      { text: `Weak spot · ${face.specialist.weakness}`, tone: 'neg' },
      { text: face.specialist.role, tone: 'plain' });
  }
  if (face.floor) {
    out.push({ text: face.floor.line, tone: 'plain' });
    if (face.floor.gap !== null && face.floor.gap > 0) out.push({ text: `+${face.floor.gap} better`, tone: 'pos' });
  }
  for (const text of face.pairingLines ?? []) out.push({ text, tone: 'note' });
  if (face.board) out.push({ text: face.board.line, tone: 'neg' });
  if (face.trait) {
    out.push({ text: face.trait.blurb, tone: 'plain' });
    if (face.trait.suits) out.push({ text: `Suits: ${face.trait.suits.join(', ')}`, tone: 'note' });
  }
  if (face.staff) {
    out.push({ text: face.staff.blurb, tone: 'plain' }, { text: `Wage ${fmtMoney(face.staff.wage)} a week`, tone: 'note' });
    if (face.staff.feeSaved > 0) out.push({ text: `Saves the ${fmtMoney(face.staff.feeSaved)} fee`, tone: 'pos' });
    if (face.staff.teaches) {
      out.push({ text: face.staff.plays?.length
        ? `Still to learn · ${face.staff.plays.join(', ')}. Buy a play or wait for a staff card, then equip it in Lineup.`
        : 'All his plays are learned. Equip them in Lineup.', tone: 'note' });
    } else if (face.staff.plays?.length) out.push({ text: `Opens ${face.staff.plays.join(', ')}; each still bought separately`, tone: 'note' });
  }
  if (face.play) {
    out.push({ text: face.play.blurb, tone: 'note' });
    if (face.play.priceSaved > 0) out.push({ text: `Saves ${fmtMoney(face.play.priceSaved)}`, tone: 'pos' });
  }
  if (face.buildCost !== undefined) out.push({ text: `Build cost ${fmtMoney(face.buildCost)}`, tone: 'note' });
  return out;
}

// ── DOM ───────────────────────────────────────────────────────────────────────

const CARD_PROMISE: Record<CardKind, string> = {
  player: 'Joins now',
  dilemma: 'Joins now',
  trait: 'On one player',
  staff: 'Hires now',
  setPlay: 'Playbook',
  decree: 'Rest of season',
  recovery: 'Any week',
  blueprint: 'Unlocks build',
  capBoost: '',
  training: 'On one player',
  partnerDrill: 'Permanent gains',
  clubExpense: 'One expense',
  booster: 'Next match',
  preparation: 'One game',
  cash: '',
  sponsor: 'Deal',
};

export function cardWeekPlayer(
  player: Pick<Player, 'position' | 'id' | 'appearanceKey' | 'age'>, overall: number, cardName?: string,
): NonNullable<CardView['player']> {
  return {
    overall, position: POSITION_SHORT[player.position], age: player.age,
    portraitSrc: portraitDataUrl(player, TRAINING_KIT),
    ...(cardName ? { cardName } : {}),
  };
}

export function cardActionPrice(face: CardFaceView): CardPrice {
  if (!face.expenses) return { kind: 'cash', amount: face.price };
  if (!face.expenses.length) return [];
  if (face.expenses[0]!.status === 'pending') return { kind: 'noUpfront' };
  return { kind: 'cash', amount: face.price, from: face.expenses.some(option => option.due !== face.price) };
}

export function cardWeekFaceView(face: CardFaceView, refusal: string | null = face.refusal): CardView {
  const { family, type, tier, kind, title, detail, effect, source, player, price } = face;
  const facts: CardFact[][] = [];
  const hasPlayerFrame = kind === 'player' && player;
  if (face.specialist) facts.push([face.title]);
  if (player) {
    const wage = `${fmtMoney(player.salary)} a year`;
    facts.push(hasPlayerFrame ? [wage] : [player.name, POSITION_SHORT[player.position], String(player.rating), wage]);
  }
  if (detail) facts.push([detail]);
  for (const { text, tone } of faceLines(face)) {
    facts.push([tone === 'pos' || tone === 'neg'
      ? { kind: 'pill', text, tone: tone === 'pos' ? 'positive' : 'caution' }
      : text]);
  }
  const replacement = replacesLine(face);
  if (replacement) facts.push([{ kind: 'pill', text: replacement, tone: 'caution' }]);
  // The shared short badge can round a release payout included in the total.
  if (face.specialist) {
    // The player's frame follows his stars. Quote the actual card tier and full price separately.
    facts.push([`${tier[0]!.toUpperCase() + tier.slice(1)} fee · ${fmtMoney(price)}`]);
  } else if (!face.expenses && price >= 1000 && (price % 100 !== 0 || price >= 1_000_000)) {
    facts.push([`${fmtMoney(price)} to play`]);
  }
  const hasLevel = kind !== 'decree' && kind !== 'blueprint' && !holdsSeparateCopies(kind);
  const upgrading = face.upgrade && face.level > 1 && face.refusal !== 'That card is already Level III.';
  return {
    family, type, tier, title: hasPlayerFrame ? player.name : title,
    ...(hasPlayerFrame ? { player: cardWeekPlayer(player, player.overall, title) } : {}),
    ...(source ? { ribbon: `From ${source}` } : {}),
    ...(hasLevel ? { level: {
      current: upgrading ? (face.level - 1) as 1 | 2 : face.level, upgrading,
      // A player or cash duplicate with no held copy goes to the hand and can be refused when it is full.
      takesSlot: kind === 'player' || kind === 'cash',
    } } : {}),
    facts, effect,
    ...(face.specialist && player ? { description: [player.position, effect, ...facts.flat().map(f =>
      typeof f === 'string' ? f : f.kind === 'pill' ? f.text : '')].join('. ') } : {}),
    promise: face.specialist && !face.floor ? 'Upgrade' : CARD_PROMISE[kind],
    price: cardActionPrice(face),
    ...(refusal ? { availability: { kind: 'refused', reason: refusal } } : {}),
  };
}

/** Name the group for the hand's actions beside the face. */
export function cardFacts(face: CardFaceView, refusal = face.refusal): HTMLElement {
  return el('div', { class: 'nrl-card-face', attrs: { role: 'group', 'aria-label': face.title } }, cardFace(cardWeekFaceView(face, refusal)));
}

export function cardAction(label: string, run: () => void, refusal: string | null = null, primary = false): HTMLButtonElement {
  const b = button(label, run, { class: primary ? 'nrl-btn-primary' : 'nrl-btn-outline' });
  b.disabled = refusal !== null;
  if (refusal) b.title = refusal;
  return b;
}

export function cardProblem(reason: string): HTMLElement {
  return el('p', { class: 'nrl-card-refusal', text: reason });
}
