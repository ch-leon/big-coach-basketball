// #1723: the picture behind the title: whose club it shows, and that the title never depends on it.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { hexToInt, PixelBuffer } from '../../src/art/pixel';
import { setTitlePlayerArt } from '../../src/art/titleTeam';
import { kitFromColors } from '../../src/art/match/kit';
import { paintTitleGround, TITLE_H, TITLE_PX, TITLE_W } from '../../src/art/match/titleGround';
import { titlePlayer } from '../../src/labs/art/trial/titlePlayer';
import { DEFAULT_PLAYER_COLORS } from '../../src/config';
import { CAPTAIN_ID } from '../../src/content/career/playerCatalogue';
import { writeSlot } from '../../src/core/save';
import { PLAYER_ID } from '../../src/systems/fixtures';
import { clearFixtureArt, titleGround } from '../../src/scenes/matchArtAhead';
import { fieldOffsetX } from '../../src/scenes/matchField';
import { mountTitleScene, titleClub } from '../../src/scenes/titleScene';
import { setTitleArt, type TitleScene } from '../../src/ui/titleArt';
import { showTitleFlow } from '../../src/ui/title';
import { stubLocalStorage } from '../commercial/memStorage';
import { leagueSlotState } from '../helpers/leagueSlot';
import { StubNode, stubDocument } from '../ui/stubDom';

const g = globalThis as { Worker?: unknown; window?: unknown };
const club = (colors: [string, string]) => ({ home: kitFromColors(colors, PLAYER_ID), away: kitFromColors(['#c0392b', '#ffffff'], 'visitors') });

describe('the club on the title', () => {
  it('is the opening captain in the default colours before there is a career', () => {
    const { home, team } = titleClub();
    expect(home).toEqual(kitFromColors(DEFAULT_PLAYER_COLORS, PLAYER_ID));
    expect(team).toHaveLength(7);
    expect(team[3]!.id).toBe(CAPTAIN_ID);
    expect(new Set(team.map((p) => p.id)).size).toBe(7);
  });

  it('is the career’s colours, chosen captain and own players', async () => {
    const state = await leagueSlotState('Title FC');
    state.league.clubs.find((c) => c.id === state.clubId)!.colors = ['#8e44ad', '#ffffff'];
    const captain = state.lineup.starters[4]!;
    state.lineup.captain = captain;
    const { home, team } = titleClub(state);
    expect(home.jersey).toBe(hexToInt('#8e44ad'));
    expect(team[3]!.id).toBe(captain);
    expect(team).toHaveLength(7);
    expect(team.every((p) => state.squad.some((q) => q.id === p.id))).toBe(true);
    expect(new Set(team.map((p) => p.id)).size).toBe(7);
  });

  it('draws each stance as a different still', () => {
    const { home, team } = titleClub();
    const stills = (['ball', 'folded', 'hips', 'stand'] as const).map((s) => titlePlayer(team[3]!, home, s));
    expect(stills.every((b) => b.opaqueCount() > 1000)).toBe(true);
    expect(new Set(stills.map((b) => Buffer.from(b.data).toString('base64'))).size).toBe(4);
  });
});

describe('the ground on the title', () => {
  afterEach(() => { delete g.Worker; delete g.window; clearFixtureArt(); });

  it('covers the whole still, the same each time, and follows the club’s colours', () => {
    const a = paintTitleGround(fieldOffsetX(), club(['#2e6fd8', '#ffffff']));
    expect([a.w, a.h]).toEqual([TITLE_W * TITLE_PX, TITLE_H * TITLE_PX]);
    expect(a.opaqueCount()).toBe(TITLE_W * TITLE_H * TITLE_PX ** 2);
    expect(Buffer.compare(Buffer.from(a.data), Buffer.from(paintTitleGround(fieldOffsetX(), club(['#2e6fd8', '#ffffff'])).data))).toBe(0);
    expect(Buffer.compare(Buffer.from(a.data), Buffer.from(paintTitleGround(fieldOffsetX(), club(['#e67e22', '#1a1a2e'])).data))).not.toBe(0);
  }, 30_000);

  it('is never painted on the title’s own thread: no worker, a failed one or an unwanted still gives nothing', async () => {
    const kits = club(['#2e6fd8', '#ffffff']);
    expect(await titleGround(kits, () => true)).toBeNull();
    let posted = 0;
    g.window ??= {};
    g.Worker = class {
      onerror: (() => void) | null = null;
      postMessage(): void { posted++; setTimeout(() => this.onerror?.(), 0); }
      terminate(): void {}
    };
    expect(await titleGround(kits, () => false)).toBeNull();
    expect(posted).toBe(0);
    expect(await titleGround(kits, () => true)).toBeNull();
    expect(posted).toBe(1);
  });
});

describe('the picture going up', () => {
  /** What reached the two canvases on the page, and each player drawn. */
  let log: string[] = [];
  let requests: { jersey: number; reply: () => void; fail: () => void }[] = [];
  const body = () => document.body as unknown as StubNode;
  const mount = () => {
    const scene = mountTitleScene(document.body);
    return { scene, node: body().children[0]! };
  };
  const asks = (n: number) => vi.waitFor(() => expect(requests).toHaveLength(n), 5000);

  beforeEach(() => {
    stubDocument();
    log = [];
    requests = [];
    vi.stubGlobal('ImageData', class { constructor(readonly data: Uint8ClampedArray) {} });
    const make = document.createElement;
    vi.stubGlobal('document', Object.assign(document, { createElement: (tag: string) => {
      const node = make(tag) as unknown as StubNode;
      const put = (what: string) => () => { if (node.className) log.push(`${node.className} ${what}`); };
      return Object.assign(node, { getContext: () => ({ putImageData: put('put'), drawImage: put('draw'), clearRect() {}, beginPath() {}, ellipse() {}, fill() {} }) });
    } }));
    setTitlePlayerArt(() => { log.push('player'); return new PixelBuffer(2, 2); });
    g.window ??= {};
    g.Worker = class {
      onmessage: ((e: unknown) => void) | null = null;
      onerror: (() => void) | null = null;
      postMessage(m: { kits: { home: { jersey: number } } }): void {
        const still = new PixelBuffer(2, 2);
        requests.push({ jersey: m.kits.home.jersey, reply: () => this.onmessage?.({ data: still }), fail: () => this.onerror?.() });
      }
      terminate(): void {}
    };
  });
  afterEach(() => { setTitlePlayerArt(); delete g.Worker; delete g.window; clearFixtureArt(); vi.unstubAllGlobals(); });

  it('shows once the ground and all seven players are done, both in one go', async () => {
    const { scene, node } = mount();
    scene.slots();
    await asks(1);
    expect(node.hasAttribute('data-ready')).toBe(false);
    requests[0]!.reply();
    await vi.waitFor(() => expect(node.hasAttribute('data-ready')).toBe(true), 5000);
    expect(node.getAttribute('data-view')).toBe('slots');
    expect(log).toEqual([...Array<string>(7).fill('player'), 'nrl-title-ground put', 'nrl-title-team draw']);
  });

  it('drops a picture that was overtaken', async () => {
    const { scene, node } = mount();
    scene.slots();
    await asks(1);
    scene.setup(['#8e44ad', '#ffffff']);
    requests[0]!.reply();
    await asks(2);
    expect(log).toEqual([]);
    expect(requests[1]!.jersey).toBe(hexToInt('#8e44ad'));
    requests[1]!.reply();
    await vi.waitFor(() => expect(node.hasAttribute('data-ready')).toBe(true), 5000);
    expect(node.getAttribute('data-view')).toBe('setup');
    expect(log).toEqual(['nrl-title-ground put']);
  });

  it('goes back to the plain background when the ground can’t be painted', async () => {
    const { scene, node } = mount();
    scene.setup(DEFAULT_PLAYER_COLORS);
    await asks(1);
    requests[0]!.reply();
    await vi.waitFor(() => expect(node.hasAttribute('data-ready')).toBe(true), 5000);
    scene.setup(['#8e44ad', '#ffffff']);
    await asks(2);
    requests[1]!.fail();
    await vi.waitFor(() => expect(node.hasAttribute('data-ready')).toBe(false), 5000);
  });
});

describe('what the title asks for', () => {
  let asked: string[] = [];
  beforeEach(() => {
    stubLocalStorage();
    stubDocument();
    asked = [];
    const scene: TitleScene = {
      slots: (career) => { asked.push(`slots ${career?.clubName ?? 'none'}`); },
      setup: (colors) => { asked.push(`setup ${colors.join()}`); },
      clear: () => { asked.push('clear'); },
    };
    setTitleArt(() => scene);
  });
  afterEach(() => { setTitleArt(); vi.unstubAllGlobals(); });

  it('shows New Club’s picked colours, then the empty slots', () => {
    const root = new StubNode('div');
    void showTitleFlow(root as unknown as HTMLElement);
    expect(asked[asked.length - 1]).toBe(`setup ${DEFAULT_PLAYER_COLORS.join()}`);
    root.querySelector('[data-nrl-primary="#8e44ad"]')!.click();
    expect(asked[asked.length - 1]).toMatch(/^setup #8e44ad,/);
    root.querySelector('[data-nrl-back]')!.click();
    expect(asked[asked.length - 1]).toBe('slots none');
  });

  it('shows the career played last', async () => {
    writeSlot(2, await leagueSlotState('Second FC'));
    const root = new StubNode('div');
    void showTitleFlow(root as unknown as HTMLElement);
    expect(asked).toEqual(['slots Second FC']);
  });
});
