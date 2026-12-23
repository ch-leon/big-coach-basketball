// tests/ui/haptics.test.ts — the buzz under a tap (src/ui/haptics.ts): which taps get one, what
// buzzes (the native plugin, then navigator.vibrate), what switches it off, and that a device
// with neither is a quiet no-op. The vitest env has no DOM, so elements are a small stand-in.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { haptic, hapticFor, hapticsAvailable, setHapticsEnabled, VIBRATE_PATTERNS, wireHaptics } from '../../src/ui/haptics';

/** A navigator whose vibrate minds its `this`, as a browser's does ("Illegal invocation"). */
function vibratingNavigator(over: object = {}) {
  const calls: unknown[] = [];
  const nav = {
    calls,
    vibrate(this: unknown, pattern: unknown): boolean {
      if (this !== nav) throw new TypeError('Illegal invocation');
      calls.push(pattern);
      return true;
    },
    ...over,
  };
  vi.stubGlobal('navigator', nav);
  return nav;
}
const media = (...on: string[]): void => {
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: on.some((o) => q.includes(o)) }));
};
function nativeApp(Haptics?: object): void {
  vi.stubGlobal('Capacitor', { isNativePlatform: () => true, Plugins: Haptics ? { Haptics } : {} });
}

beforeEach(() => { setHapticsEnabled(undefined); media(); });
afterEach(() => { setHapticsEnabled(undefined); vi.unstubAllGlobals(); });

describe('haptic(): what buzzes', () => {
  it('falls back to navigator.vibrate, called on navigator, with each kind\'s pattern', () => {
    const nav = vibratingNavigator();
    for (const kind of ['tap', 'press', 'success', 'warning'] as const) expect(haptic(kind)).toBe(true);
    expect(nav.calls).toEqual([VIBRATE_PATTERNS.tap, VIBRATE_PATTERNS.press, VIBRATE_PATTERNS.success, VIBRATE_PATTERNS.warning]);
  });

  it('uses the Capacitor plugin in an app built with it, and leaves vibrate alone', () => {
    const nav = vibratingNavigator();
    const impact = vi.fn(async () => {});
    const notification = vi.fn(async () => {});
    nativeApp({ impact, notification });
    for (const kind of ['tap', 'press', 'success', 'warning'] as const) expect(haptic(kind)).toBe(true);
    expect(impact.mock.calls).toEqual([[{ style: 'LIGHT' }], [{ style: 'MEDIUM' }]]);
    expect(notification.mock.calls).toEqual([[{ type: 'SUCCESS' }], [{ type: 'WARNING' }]]);
    expect(nav.calls).toEqual([]);
  });

  it('gives each BIFF impact its own feel, on the web and through the plugin', () => {
    const kinds = ['block', 'hit', 'hurt', 'bigHit', 'bigHurt', 'knockdown'] as const;
    const nav = vibratingNavigator();
    for (const kind of kinds) expect(haptic(kind)).toBe(true);
    expect(new Set(nav.calls.map((c) => JSON.stringify(c))).size).toBe(kinds.length);
    const total = (kind: typeof kinds[number]): number => [VIBRATE_PATTERNS[kind]].flat().filter((_, i) => i % 2 === 0).reduce((a, b) => a + b, 0);
    for (const soft of ['block', 'hit', 'hurt'] as const) {
      for (const strong of ['bigHit', 'bigHurt', 'knockdown'] as const) expect(total(strong)).toBeGreaterThan(total(soft));
    }
    const calls: unknown[] = [];
    const record = async (options: unknown) => { calls.push(options); };
    nativeApp({ impact: record, notification: record, vibrate: record });
    for (const kind of kinds) expect(haptic(kind)).toBe(true);
    expect(calls).toEqual([{ style: 'LIGHT' }, { style: 'MEDIUM' }, { type: 'WARNING' }, { style: 'HEAVY' }, { type: 'ERROR' }, { duration: 250 }]);
    nativeApp({ impact: record, notification: record }); // a plugin without vibrate
    expect(haptic('knockdown')).toBe(true);
    expect(calls[calls.length - 1]).toEqual({ type: 'ERROR' });
  });

  it('an app without the plugin, or a web page with Capacitor loaded, falls back to vibrate', () => {
    const nav = vibratingNavigator();
    nativeApp();
    expect(haptic('tap')).toBe(true);
    vi.stubGlobal('Capacitor', { isNativePlatform: () => false, Plugins: { Haptics: { impact: () => { throw new Error('web'); } } } });
    expect(haptic('tap')).toBe(true);
    expect(nav.calls).toHaveLength(2);
  });

  it('does nothing, and throws nothing, where there is nothing to buzz', () => {
    vi.stubGlobal('navigator', {}); // iPhone Safari, WebKit
    expect(haptic('tap')).toBe(false);
    vi.stubGlobal('navigator', undefined);
    vi.stubGlobal('matchMedia', undefined);
    expect(haptic('press')).toBe(false);
    expect(hapticsAvailable()).toBe(false);
  });

  it('swallows a refusal: a vibrate that throws, a plugin that throws or rejects', async () => {
    vibratingNavigator({ vibrate: () => { throw new Error('blocked'); } });
    expect(haptic('tap')).toBe(false);
    nativeApp({ impact: () => { throw new Error('no motor'); }, notification: () => Promise.reject(new Error('no motor')) });
    expect(haptic('tap')).toBe(false);
    expect(haptic('success')).toBe(true);
    await new Promise((r) => setTimeout(r, 0)); // an unhandled rejection would fail the run here
  });

  it('does not ask before the page has been touched (Chrome logs an error for it)', () => {
    const nav = vibratingNavigator({ userActivation: { hasBeenActive: false } });
    expect(haptic('success')).toBe(false);
    expect(nav.calls).toEqual([]);
    vibratingNavigator({ userActivation: { hasBeenActive: true } });
    expect(haptic('success')).toBe(true);
  });
});

describe('what switches it off', () => {
  it('prefers-reduced-motion, for the web and the plugin', () => {
    const nav = vibratingNavigator();
    media('prefers-reduced-motion');
    expect(haptic('press')).toBe(false);
    const impact = vi.fn(async () => {});
    nativeApp({ impact, notification: impact });
    expect(haptic('press')).toBe(false);
    expect(nav.calls).toEqual([]);
    expect(impact).not.toHaveBeenCalled();
  });

  it('the save\'s setting: on when absent, off only when false', () => {
    vibratingNavigator();
    setHapticsEnabled(false);
    expect(haptic('tap')).toBe(false);
    setHapticsEnabled(true);
    expect(haptic('tap')).toBe(true);
    setHapticsEnabled(undefined);
    expect(haptic('tap')).toBe(true);
  });

  it('wireHaptics follows the setting as it changes, and feels a signing, a building and a blocked week', () => {
    const nav = vibratingNavigator();
    const on = new Map<string, (p: never) => void>();
    const events = { on: (name: string, fn: (p: never) => void) => { on.set(name, fn); return () => {}; } };
    const fire = (name: string, payload: unknown = {}): void => on.get(name)!(payload as never);
    wireHaptics(events as unknown as Parameters<typeof wireHaptics>[0], { haptics: false });
    fire('player:signed');
    expect(nav.calls).toEqual([]);
    fire('state:changed', { settings: { haptics: true } });
    fire('player:signed');
    fire('facility:placed');
    fire('week:blocked');
    expect(nav.calls).toEqual([VIBRATE_PATTERNS.success, VIBRATE_PATTERNS.success, VIBRATE_PATTERNS.warning]);
  });
});

describe('hapticsAvailable(): whether Settings shows the switch', () => {
  it('on the web, a vibrate and a touch screen; desktop Chrome has the first without the second', () => {
    vibratingNavigator();
    expect(hapticsAvailable()).toBe(false);
    media('pointer: coarse');
    expect(hapticsAvailable()).toBe(true);
    vi.stubGlobal('navigator', {});
    expect(hapticsAvailable()).toBe(false);
  });

  it('in the app, the plugin', () => {
    vibratingNavigator();
    media('pointer: coarse');
    nativeApp();
    expect(hapticsAvailable()).toBe(false);
    nativeApp({ impact: async () => {}, notification: async () => {} });
    expect(hapticsAvailable()).toBe(true);
  });
});

/** An element that answers the selectors haptics.ts asks: compounds of tag, class and attribute, `>` and descent. */
class Fake {
  constructor(readonly tag: string, readonly cls = '', readonly parent: Fake | null = null, readonly attrs: Record<string, string> = {}) {}
  private one(sel: string): boolean {
    return (sel.match(/\*|:disabled|\[[^\]]+\]|\.[\w-]+|^[a-z]+/g) ?? []).every((p) => {
      if (p === '*') return true;
      if (p === ':disabled') return 'disabled' in this.attrs;
      if (p[0] === '.') return this.cls.split(' ').includes(p.slice(1));
      const attr = p.match(/^\[([\w-]+)(?:="([^"]*)")?\]$/);
      return attr ? attr[1]! in this.attrs && (attr[2] === undefined || this.attrs[attr[1]!] === attr[2]) : this.tag === p;
    });
  }
  matches(list: string): boolean {
    return list.split(', ').some((sel) => {
      const parts = sel.split(' ');
      if (!this.one(parts[parts.length - 1]!)) return false;
      if (parts.length === 1) return true;
      if (parts[1] === '>') return this.parent?.one(parts[0]!) ?? false;
      for (let n = this.parent; n; n = n.parent) if (n.one(parts[0]!)) return true;
      return false;
    });
  }
  closest(sel: string): Fake | null { return this.matches(sel) ? this : this.parent?.closest(sel) ?? null; }
}
const feel = (node: Fake) => hapticFor(node as unknown as Element);

describe('hapticFor(): which taps are felt', () => {
  const tabs = new Fake('div', 'nrl-dock-tabs nrl-nav');
  const seg = new Fake('div', 'nrl-seg');

  it('a tab, a tile, a segment, a card and a player row are light, from anything inside them', () => {
    expect(feel(new Fake('span', 'nrl-nav-label', new Fake('button', 'nrl-btn', tabs)))).toBe('tap');
    expect(feel(new Fake('button', 'nrl-btn', new Fake('div', 'nrl-nav-sheet')))).toBe('tap');
    expect(feel(new Fake('button', 'nrl-btn', seg, { 'aria-pressed': 'false' }))).toBe('tap');
    expect(feel(new Fake('img', '', new Fake('button', 'nrl-pcard')))).toBe('tap');
    expect(feel(new Fake('button', 'nrl-cardpart'))).toBe('tap');
    expect(feel(new Fake('div', 'nrl-row nrl-card-open'))).toBe('tap');
  });

  it('a primary button and PLAY WEEK are firmer; an armed button about to act warns', () => {
    expect(feel(new Fake('button', 'nrl-btn nrl-btn-primary'))).toBe('press');
    expect(feel(new Fake('span', '', new Fake('button', 'nrl-btn nrl-dock-advance')))).toBe('press');
    expect(feel(new Fake('button', 'nrl-title-btn nrl-title-btn-go'))).toBe('press');
    expect(feel(new Fake('button', 'nrl-btn nrl-btn-armed'))).toBe('warning');
    expect(feel(new Fake('button', 'nrl-btn', null, { 'data-armed': '' }))).toBe('warning');
  });

  it('what does nothing feels like nothing: disabled, already selected, a plain button, bare ground', () => {
    expect(feel(new Fake('button', 'nrl-btn nrl-btn-primary', null, { disabled: '' }))).toBeNull();
    expect(feel(new Fake('button', 'nrl-cardpart', null, { 'aria-disabled': 'true' }))).toBeNull();
    expect(feel(new Fake('button', 'nrl-btn', seg, { 'aria-pressed': 'true' }))).toBeNull();
    expect(feel(new Fake('button', 'nrl-btn'))).toBeNull();
    expect(feel(new Fake('div', 'nrl-screen-head'))).toBeNull();
    // A button on a tappable row is the button's tap, not the row's.
    expect(feel(new Fake('button', 'nrl-btn', new Fake('div', 'nrl-row nrl-card-open')))).toBeNull();
  });
});

describe('listenForHaptics(): one capturing listener', () => {
  beforeEach(() => { vi.resetModules(); });

  it('feels a finger\'s tap once, and not a key press, a click from code or a mouse', async () => {
    const nav = vibratingNavigator();
    const added: { type: string; fn: (e: object) => void; opts: unknown }[] = [];
    vi.stubGlobal('Element', Fake);
    vi.stubGlobal('document', { addEventListener: (type: string, fn: (e: object) => void, opts: unknown) => { added.push({ type, fn, opts }); } });
    const fresh = await import('../../src/ui/haptics');
    fresh.listenForHaptics();
    fresh.listenForHaptics();
    expect(added).toHaveLength(1);
    expect(added[0]).toMatchObject({ type: 'click', opts: { capture: true, passive: true } });
    const target = new Fake('button', 'nrl-pcard');
    // Before the save's setting is handed over (the title screen), nothing buzzes.
    added[0]!.fn({ target, detail: 1, pointerType: 'touch' });
    expect(nav.calls).toHaveLength(0);
    fresh.setHapticsEnabled(undefined);
    added[0]!.fn({ target, detail: 1, pointerType: 'touch' });
    added[0]!.fn({ target, detail: 1 }); // a browser whose click carries no pointerType
    expect(nav.calls).toHaveLength(2);
    added[0]!.fn({ target, detail: 0 });
    added[0]!.fn({ target, detail: 1, pointerType: 'mouse' });
    added[0]!.fn({ target: null, detail: 1 });
    expect(nav.calls).toHaveLength(2);
  });
});
