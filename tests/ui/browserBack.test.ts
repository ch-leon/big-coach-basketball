import { expect, it, vi } from 'vitest';
import { installBack } from '../../src/ui/back';
import { activeScreen, closeScreen, el, openScreen } from '../../src/ui/dom';
import { stubDocument } from './stubDom';

it('reuses a restored entry and keeps a sheet opened during history cleanup', async () => {
  stubDocument();
  const win = Object.assign(new EventTarget(), { location: new URL('https://game.test/?e2e#nrl-back') });
  const pop = () => {
    const oldURL = win.location.href;
    win.location.hash = '';
    win.dispatchEvent(Object.assign(new Event('hashchange'), { oldURL }));
  };
  const history = { back: vi.fn() };
  vi.stubGlobal('history', history);
  vi.stubGlobal('window', win);
  try {
    installBack();
    openScreen(el('div'));
    await Promise.resolve();
    expect(history.back).not.toHaveBeenCalled();
    expect(win.location.hash).toBe('#nrl-back');
    closeScreen();
    await Promise.resolve();
    expect(history.back).toHaveBeenCalledOnce();
    const squad = openScreen(el('div'));
    await Promise.resolve();
    pop();
    expect(activeScreen()).toBe(squad);
    expect(win.location.hash).toBe('#nrl-back');
    pop();
    expect(activeScreen()).toBeNull();
  } finally {
    closeScreen();
    await Promise.resolve();
    vi.unstubAllGlobals();
  }
});

it('steps back off an inactive marker reached with Forward, only once', () => {
  stubDocument();
  const win = Object.assign(new EventTarget(), { location: new URL('https://game.test/') });
  const move = (hash: string) => {
    const oldURL = win.location.href;
    win.location.hash = hash;
    win.dispatchEvent(Object.assign(new Event('hashchange'), { oldURL }));
  };
  const history = { back: vi.fn() };
  vi.stubGlobal('history', history);
  vi.stubGlobal('window', win);
  try {
    installBack();
    move('#nrl-back');
    expect(history.back).toHaveBeenCalledOnce();
    move('');
    expect(history.back).toHaveBeenCalledOnce();
    expect(win.location.hash).toBe('');
  } finally {
    vi.unstubAllGlobals();
  }
});
