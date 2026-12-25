import { careerActionClock } from '../core/season';
// Real club-to-club transfers: quote without writes, then revalidate and commit once.
import { getState, setState, stateInstallation, type GameState, type Player } from '../core/state';
import { bus, type Events } from '../core/events';
import { reconcileMiniMissionRoster } from './miniMissions/participants';
import { returnDepartingGear } from './gear';
import { getActiveSlot } from '../core/save';
import { careerNamespace } from '../core/storage/local';
import { parkedLeagueFixture } from './parkedLeagueFixture';
import { rosterIntervalProblem } from './playerAssignmentCommit';
import { campDisposalProblem } from './playerAssignments';
import { SQUAD_CAP, SQUAD_MIN } from '../config';
import { importRoom, importsFullText } from '../data/imports';
import { overallRating } from '../data/player';
import { saleOfferQuote } from '../data/financeRules';
import { commitment, publishedCap, reconcileProtection, releaseTerms, salaryDemand, type CapAccount, contractActionView } from './cap';
import { forgetPromise } from '../data/promises';
import { bookPlayerMovement, closeClubSpell, openClubSpell, ownerOf } from './playerCareer';
import { makeRoom, withDerivedStrength } from './rivals';
import type { SignResult } from './freeagency';
import { fmtMoney } from '../utils/money';

export interface SaleOffer {
  playerId: string; sellerId: string; buyerId: string; fee: number;
  season: number; week: number; playerFingerprint: string; actionKey?: string;
}
type Refusal = { ok: false; reason: string; message: string };
export type SalePreview = { ok: true; offer: SaleOffer; buyerCommitments: { season: number; used: number; cap: number }[] } | Refusal;
export type SaleTransition = { ok: true; state: GameState; offer: SaleOffer; notices: Events['ui:notify'][] } | Refusal;
const refuse = (reason: string, message: string): Refusal => ({ ok: false, reason, message });
const validMoney = (n: number): boolean => Number.isSafeInteger(n) && n >= 0;
function fingerprint(p: Player): string {
  return JSON.stringify({ id: p.id, name: p.name, position: p.position, age: p.age,
    stats: p.stats, ceilings: p.ceilings, learnedCentre:p.learnedCentre, deal: p.deal, contractWeeks: p.contractWeeks,
    history: p.clubHistory, emergency: p.emergencyDealEndSeason });
}
function club(state: GameState, id: string): { squad: Player[]; cash: number; capAccount: CapAccount } | undefined {
  if (id === state.clubId) return { squad: state.squad, cash: state.money, capAccount: state.capAccount };
  const c = state.league.clubs.find(x => x.id === id);
  return c?.squad && c.cash !== undefined && c.capAccount ? { squad: c.squad, cash: c.cash, capAccount: c.capAccount } : undefined;
}
/**
 * The buying squad with a place for `p`, or null when it has none. A full rival lets its weakest
 * man go and pays him out, as it does for a free agent: every rival opens the season at the cap,
 * so without this nobody could buy. Your own club has to make its own room.
 */
function roomFor(state: GameState, buyerId: string, p: Player): { squad: Player[]; released: Player | null; payout: number } | null {
  const buyer = club(state, buyerId)!;
  if (buyerId === state.clubId) return buyer.squad.length < SQUAD_CAP ? { squad: buyer.squad, released: null, payout: 0 } : null;
  const room = makeRoom(buyer.squad, p);
  if (!room) return null;
  const { season, week, duration } = careerActionClock(state);
  return { ...room, payout: room.released ? releaseTerms(room.released, season, week, duration).payout : 0 };
}
export function transferCommitments(state: GameState, buyerId: string, p: Player) {
  const buyer = club(state, buyerId)!; const cap = publishedCap(buyer.capAccount);
  const end = p.deal?.renewal?.endSeason ?? p.deal?.endSeason ?? state.season;
  const squad = roomFor(state, buyerId, p)?.squad ?? buyer.squad;
  const rows: { season: number; used: number; cap: number }[] = [];
  for (let season = careerActionClock(state).season; season <= end; season++) rows.push({ season, used: commitment([...squad, p], season), cap });
  return rows;
}
/** Seller refusals apply to every candidate and must remain visible in quotes. */
function checkSeller(state: GameState, sellerId: string, playerId: string, fee: number): Refusal | null {
  if (sellerId === state.clubId) {
    const assignment = campDisposalProblem(state,playerId);
    if (assignment) return refuse('assignment',assignment);
  }
  const seller = club(state, sellerId);
  if (!seller) return refuse('not-found', 'The selling club is no longer available.');
  const p = seller.squad.find(x => x.id === playerId);
  try { if (!p || ownerOf(state, playerId) !== sellerId) return refuse('not-found', 'That player is no longer at the selling club.'); }
  catch { return refuse('invalid-owner', 'That player has conflicting ownership records.'); }
  const season = careerActionClock(state).season;
  const agreement = contractActionView(state, p!).deal;
  if (!agreement || (careerActionClock(state).structural && agreement.startSeason > season) || agreement.endSeason < season || !p!.clubHistory) return refuse('no-contract', 'There is no current agreement to transfer.');
  if ((p!.emergencyDealEndSeason ?? 0) >= season) return refuse('scholarship', 'An emergency scholarship cannot generate transfer proceeds.');
  // Your own club has no minimum squad: a coach may sell down and live with it. A rival keeps a playable side.
  if (sellerId !== state.clubId && seller.squad.length <= SQUAD_MIN) return refuse('squad-min', `The selling squad cannot drop below ${SQUAD_MIN}.`);
  // Receiving proceeds may reduce an existing negative balance. Only the buyer
  // spends cash, and that side must still fund the entire fee without debt.
  if (!validMoney(fee) || !Number.isSafeInteger(seller.cash) || !Number.isSafeInteger(seller.cash + fee)) return refuse('invalid-funds', 'The selling balance or transfer fee is invalid.');
  return null;
}
function check(state: GameState, sellerId: string, buyerId: string, playerId: string, fee: number): Refusal | null {
  const sellerRefusal = checkSeller(state, sellerId, playerId, fee);
  if (sellerRefusal) return sellerRefusal;
  const buyer = club(state, buyerId);
  if (!buyer || sellerId === buyerId) return refuse('not-found', 'The named buying club is no longer available.');
  const p = club(state, sellerId)!.squad.find(x => x.id === playerId)!;
  if (buyerId === state.clubId && !importRoom(state.squad, p)) return refuse('import-spots', importsFullText(state.squad));
  const room = roomFor(state, buyerId, p);
  if (!room) return refuse('squad-full', 'The buying squad is full.');
  if (!validMoney(buyer.cash)) return refuse('invalid-funds', 'The buying club requires valid available funds.');
  if (buyer.cash < fee + room.payout) return refuse('insufficient-funds', 'The buying club cannot afford that fee.');
  if (transferCommitments(state, buyerId, p).some(row => row.used > row.cap)) return refuse('over-cap', 'The existing deal and queued renewal do not fit the buyer’s salary cap.');
  return null;
}
function offerFor(state: GameState, sellerId: string, buyerId: string, p: Player, fee: number): SaleOffer {
  const clock = careerActionClock(state);
  return { playerId: p.id, sellerId, buyerId, fee, season: clock.season, week: clock.week, playerFingerprint: fingerprint(p), ...(clock.structural ? { actionKey: clock.key } : {}) };
}
/** Need first, then an improvement at the position, then stable club ID. No RNG. */
function preparePlayerSale(state: GameState, playerId: string): SalePreview {
  const p = state.squad.find(x => x.id === playerId);
  if (!p) return refuse('not-found', 'Player not found.');
  const fee = saleOfferQuote(salaryDemand(p));
  const sellerRefusal = checkSeller(state, state.clubId, playerId, fee);
  if (sellerRefusal) return sellerRefusal;
  const candidates = state.league.clubs.filter(c => c.id !== state.clubId && c.squad).map(c => {
    const position = c.squad!.filter(x => x.position === p.position);
    return { id: c.id, need: Math.max(0, 2 - position.length), improvement: overallRating(p) - Math.max(0, ...position.map(overallRating)) };
  }).filter(c => (c.need > 0 || c.improvement > 0) && !check(state, state.clubId, c.id, p.id, fee))
    .sort((a, b) => b.need - a.need || b.improvement - a.improvement || a.id.localeCompare(b.id));
  const buyer = candidates[0];
  if (!buyer) return refuse('no-buyer', 'No club currently needs him and can fund his fee and existing contract. Nothing was changed.');
  return { ok: true, offer: offerFor(state, state.clubId, buyer.id, p, fee), buyerCommitments: transferCommitments(state, buyer.id, p) };
}
type SaleOwner = { state: GameState; installation: number; slot: number; namespace: string | null };
const saleOwners = new WeakMap<SaleOffer,SaleOwner>();

/** Detached quotes support projections. A confirmation belongs to the installed career that requested it. */
export function quotePlayerSale(state: GameState, playerId: string): SalePreview {
  const installed = stateInstallation() > 0 && state === getState();
  if (installed && parkedLeagueFixture(state)) return refuse('match-active','Resume the saved match before changing the squad.');
  const preview = preparePlayerSale(state,playerId);
  if (installed && preview.ok) {
    Object.freeze(preview.offer);
    saleOwners.set(preview.offer,{state,installation:stateInstallation(),slot:getActiveSlot(),namespace:careerNamespace()});
  }
  return preview;
}

/** Shared pure boundary for authored rival offers and ordinary sales. */
export function transferBetweenClubs(state: GameState, sellerId: string, buyerId: string, playerId: string, fee: number): SaleTransition {
  if (sellerId === state.clubId) {
    const held = rosterIntervalProblem(state);
    if (held) return refuse('match-active',held);
  }
  const blocked = check(state, sellerId, buyerId, playerId, fee); if (blocked) return blocked;
  const seller = club(state, sellerId)!; const p = seller.squad.find(x => x.id === playerId)!;
  const offer = offerFor(state, sellerId, buyerId, p, fee);
  const clock = careerActionClock(state);
  let moved = openClubSpell(closeClubSpell(forgetPromise(contractActionView(state, p)), clock, 'transfer'), buyerId, clock, 'transfer', fee);
  if (buyerId === state.clubId) moved = { ...moved, joinedSeason: clock.season };
  const leaving = seller.squad.filter(x => x.id !== playerId);
  const room = roomFor(state, buyerId, p)!;
  const arriving = [...room.squad, moved];
  let released: Player[] = [];
  if (room.released) {
    const { deal: _ended, ...free } = closeClubSpell(room.released, clock, 'release');
    released = [{ ...free, injuredWeeks: 0, contractWeeks: 0 }];
  }
  const clubs = state.league.clubs.map(c => {
    if (c.id === state.clubId || c.id !== sellerId && c.id !== buyerId) return c;
    const squad = c.id === sellerId ? leaving : arriving;
    return withDerivedStrength({ ...c, squad, cash: c.cash! + (c.id === sellerId ? fee : -fee - room.payout),
      capAccount: reconcileProtection(squad, c.capAccount!, clock.season) });
  });
  const ownSeller = sellerId === state.clubId; const ownBuyer = buyerId === state.clubId;
  const squad = ownSeller ? leaving : ownBuyer ? arriving : state.squad;
  let next: GameState = { ...state, squad, freeAgents: [...state.freeAgents, ...released], league: { ...state.league, clubs },
    capAccount: reconcileProtection(squad, state.capAccount, clock.season),
    ...(ownSeller ? { lineup: { ...state.lineup,
      starters: state.lineup.starters.map(id => id === playerId ? null : id),
      bench: state.lineup.bench.filter(id => id !== playerId),
      captain: state.lineup.captain === playerId ? null : state.lineup.captain } } : {}) };
  if (ownSeller || ownBuyer) next = bookPlayerMovement(next, ownSeller ? fee : -fee, 'transfers', clock);
  const returned = returnDepartingGear(reconcileMiniMissionRoster(next), ownSeller ? [p] : []);
  return { ok: true, ...returned, offer };
}
export function applyPlayerSale(state: GameState, offer: SaleOffer): SaleTransition {
  const clock = careerActionClock(state);
  if (offer.sellerId !== state.clubId || offer.season !== clock.season || offer.week !== clock.week || (clock.structural && offer.actionKey !== clock.key)) return refuse('stale-offer', 'This offer has expired. Review a new offer.');
  const preview = preparePlayerSale(state, offer.playerId);
  if (!preview.ok && (preview.reason === 'assignment' || preview.reason === 'match-active')) return preview;
  if (!preview.ok || Object.keys(preview.offer).some(key => preview.offer[key as keyof SaleOffer] !== offer[key as keyof SaleOffer])) return refuse('stale-offer', 'The player or buying club’s terms have changed. Review a new offer.');
  return transferBetweenClubs(state, offer.sellerId, offer.buyerId, offer.playerId, offer.fee);
}
export function confirmPlayerSale(offer: SaleOffer): SignResult {
  const state = getState();
  const held = rosterIntervalProblem(state);
  if (held) return refuse('match-active',held);
  const owner = saleOwners.get(offer);
  if (!owner || owner.state !== state || owner.installation !== stateInstallation() || owner.slot !== getActiveSlot() || owner.namespace !== careerNamespace())
    return refuse('stale-offer','The career changed. Review the sale again.');
  const result = applyPlayerSale(state, offer); if (!result.ok) return result;
  setState(result.state);
  for (const notice of result.notices) bus.emit('ui:notify', notice);
  bus.emit('money:changed', { delta: offer.fee, reason: `sell:${offer.playerId}`, balance: result.state.money, booked: true, stamp: { season: offer.season, week: offer.week } });
  const buyer = result.state.league.clubs.find(c => c.id === offer.buyerId)!;
  const player = buyer.squad!.find(p => p.id === offer.playerId)!;
  bus.emit('ui:notify', { text: `Sold ${player.name} to ${buyer.name} for ${fmtMoney(offer.fee)}.`, kind: 'success' });
  return { ok: true };
}
