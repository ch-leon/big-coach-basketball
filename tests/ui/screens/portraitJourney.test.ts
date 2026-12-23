import { createHash } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { kitFromColors, kitFromDesign, type Kit } from '../../../src/art/match/kit';
import { portraitDataUrl, setPortraitRenderer, TRAINING_KIT } from '../../../src/art/portrait';
import { bus, type Events } from '../../../src/core/events';
import { exportSave, importSave } from '../../../src/core/save';
import { getState, loadState, setState, type Player } from '../../../src/core/state';
import { overallRating } from '../../../src/data/player';
import { profileAppearanceKey } from '../../../src/data/playerAppearance';
import { framedBust } from '../../../src/labs/art/chibi/portrait';
import { signPlayer, signingFee } from '../../../src/systems/freeagency';
import { prepareLeagueCareer } from '../../../src/systems/leagueCareerSetup';
import { discoveredFreeAgents } from '../../../src/systems/playerCareer';
import { confirmPlayerSale, quotePlayerSale } from '../../../src/systems/playerTransfers';
import { closeModal, closeScreen } from '../../../src/ui/dom';
import { openContractsScreen } from '../../../src/ui/screens/contracts';
import { clubColors, openKitDesigner, startingDesign } from '../../../src/ui/screens/kit';
import { buildMatchReport, showFullTime } from '../../../src/ui/screens/matchReport';
import { openPlayerPage } from '../../../src/ui/screens/player';
import { stubDocument, type StubNode } from '../stubDom';

// Prime the real cache with a fingerprint in place of a canvas URL. A screen
// using the wrong kit, build or key misses this entry in the canvas-free DOM.
function fingerprint(player: Player, kit: Kit) {
  return portraitDataUrl(player, kit, image => {
    const chin = image.w * 62 * 4;
    return [image.data.subarray(0, chin), image.data.subarray(chin)]
      .map(bytes => createHash('sha256').update(bytes).digest('hex')).join('/');
  });
}
const node = (element: HTMLElement) => element as unknown as StubNode;
const src = (root: StubNode, selector: string) => root.querySelector(selector)?.getAttribute('src');

function award(name: string, teamId: string) {
  const state = getState();
  const rival = state.league.clubs.find(c => c.id !== state.clubId)!;
  const fixture = { round: 1, homeId: state.clubId, awayId: rival.id };
  const result: Events['match:finished']['result'] = {
    homeScore: 6, awayScore: 6, events: [], injuries: [], weather: 'clear', momentumTimeline: [],
    stats: { possession: [50, 50], tackles: [0, 0], errors: [0, 0], tries: [1, 1] },
  };
  const report = buildMatchReport(result, fixture, { [state.clubId]: state.clubName, [rival.id]: rival.name },
    { name, teamId, tries: 1, tackles: 3, lineBreaks: 1, score: 10 });
  return node(showFullTime(report, result, fixture));
}

describe('one portrait through the career (#1414)', () => {
  beforeEach(() => {
    bus.clear();
    stubDocument();
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    setPortraitRenderer(framedBust);
  });
  afterEach(() => {
    closeModal();
    closeScreen();
    setPortraitRenderer();
    bus.clear();
    vi.unstubAllGlobals();
  });

  it.each([false, true])('keeps the face across signing, contracts, award, sale and reload (Card Week %s)', async cardWeek => {
    const s = await prepareLeagueCareer({ clubName: 'Bluewater', seed: 552321272, cardWeek });
    loadState(s);
    expect(Boolean(s.cardWeek)).toBe(cardWeek);
    const agent = discoveredFreeAgents(s).find(p => p.appearanceKey === profileAppearanceKey('v1-market-055'))!;
    const neutral = fingerprint(agent, TRAINING_KIT);
    expect(src(node(openPlayerPage(agent, { kind: 'freeAgent' })), '.nrl-player-portrait')).toBe(neutral);
    closeModal();
    expect(signPlayer(s, agent.id).ok).toBe(true);
    expect(getState().money).toBe(s.money - signingFee(s, agent));
    const signed = getState().squad.find(p => p.id === agent.id)!;
    const home = s.league.clubs.find(c => c.id === s.clubId)!;
    const shirt = fingerprint(signed, kitFromColors(home.colors, home.id));
    expect(shirt.split('/')[0]).toBe(neutral.split('/')[0]);
    expect(shirt).not.toBe(neutral);
    const contracts = node(openContractsScreen());
    const row = contracts.querySelector(`[data-contract="${signed.id}"]`)!;
    expect(src(row, '.nrl-contract-face')).toBe(shirt);
    closeScreen();
    expect(src(award(signed.name, home.id), '.nrl-ft-face')).toBe(shirt);

    const quote = quotePlayerSale(getState(), signed.id);
    if (!quote.ok) throw Error(quote.message);
    expect(confirmPlayerSale(quote.offer).ok).toBe(true);
    const restored = importSave(exportSave(getState()));
    if (!restored.ok) throw Error(restored.message);
    loadState(restored.state);
    const club = getState().league.clubs.find(c => c.id === quote.offer.buyerId)!;
    const moved = club.squad!.find(p => p.id === signed.id)!;
    const away = fingerprint(moved, kitFromColors(club.colors, club.id));
    expect(away.split('/')[0]).toBe(shirt.split('/')[0]);
    expect(away).not.toBe(shirt);
    expect(award(signed.name, home.id).querySelector('.nrl-ft-badge')).toBeTruthy();
    const detail = node(openPlayerPage(moved, { kind: 'rival', club }));
    expect(src(detail, '.nrl-player-portrait')).toBe(away);
    const edit = { ...club, name: 'New colours', colors: ['#008566', '#ffffff'] as [string, string] };
    const updated = fingerprint(moved, kitFromColors(edit.colors, club.id));
    const { league } = getState();
    setState({ league: { ...league, clubs: league.clubs.map(c => c.id === club.id ? edit : c) } });
    expect(src(detail, '.nrl-player-portrait')).toBe(updated);
    expect(detail.querySelector('.nrl-back')?.textContent).toContain(edit.name);
  });

  it('uses the featured player’s natural build in the kit designer too', async () => {
    const s = await prepareLeagueCareer({ clubName: 'Bluewater', seed: 552321272 });
    loadState(s);
    const star = [...s.squad].sort((a, b) => overallRating(b) - overallRating(a))[0]!;
    const expected = fingerprint(star, kitFromDesign(clubColors(s)[0], startingDesign(s)));
    expect(src(node(openKitDesigner()), '.nrl-kit-portrait')).toBe(expected);
  });

  it('uses initials when a rival matches a squad name or two teammates share it', async () => {
    const s = await prepareLeagueCareer({ clubName: 'Bluewater', seed: 552321272 });
    loadState(s);
    const home = s.league.clubs.find(c => c.id === s.clubId)!;
    const name = s.squad[0]!.name;
    const shirt = fingerprint(s.squad[0]!, kitFromColors(home.colors, home.id));
    expect(src(award(name, s.clubId), '.nrl-ft-face')).toBe(shirt);
    const rival = s.league.clubs.find(c => c.id !== s.clubId)!;
    expect(award(name, rival.id).querySelector('.nrl-ft-badge')).toBeTruthy();
    setState({ squad: s.squad.map((p, i) => i === 1 ? { ...p, name } : p) });
    expect(award(name, s.clubId).querySelector('.nrl-ft-badge')).toBeTruthy();
  });
});
