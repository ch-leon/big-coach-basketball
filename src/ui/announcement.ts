// An inert presentation seam for launch announcements (#451). No provider,
// default announcement, gameplay dependencies or automatic startup hook.
import { activeScreen, button, closeModal, dialogOpen, el, getRoot, openModal } from './dom';
import { PORTRAIT_QUERY } from './orientation';

export const ANNOUNCEMENT_SEEN_KEY = 'hoops-sim-announcement-seen';
export type AnnouncementSurface = 'title' | 'between-matches' | 'unavailable';
const ACTIONS = ['settings', 'guide', 'league'] as const;
const TITLE_ID = 'nrl-announcement-title';
const BODY_ID = 'nrl-announcement-body';
export type AnnouncementAction = typeof ACTIONS[number];

type Cta =
  | { kind: 'action'; label: string; action: AnnouncementAction }
  | { kind: 'link'; label: string; url: string };
type Announcement = { title: string; body: string; cta: Cta; image: { src: string; alt: string } | null };

function fields(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' ? value as Record<string, unknown> : {};
}

function copy(value: unknown, limit: number): string | null {
  if (typeof value !== 'string' || value.length > limit) return null;
  return value.trim() || null;
}

function httpsLink(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 2048 || !/^https:\/\/[^/]/i.test(value) || /[\s\\\u0000-\u001f\u007f]/u.test(value)) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

/** Plain copy; optional images are relative to the trusted game base, including a Pages subpath. */
function readAnnouncement(raw: unknown, appBase: URL): Announcement | null {
  const input = fields(raw);
  const title = copy(input.title, 100);
  const body = copy(input.body, 1200);
  const target = fields(input.cta);
  const label = copy(target.label, 48);
  if (!title || !body || !label) return null;

  let cta: Cta;
  if (target.kind === 'action' && ACTIONS.some(action => action === target.action)) {
    cta = { kind: 'action', label, action: target.action as AnnouncementAction };
  } else if (target.kind === 'link') {
    const url = httpsLink(target.url);
    if (!url) return null;
    cta = { kind: 'link', label, url };
  } else return null;

  const art = fields(input.image);
  const path = typeof art.src === 'string' && art.src.length <= 200
    ? /^\/?(promo\/(?:[a-z\d_-]+\/)*[a-z\d_-]+\.(?:avif|gif|jpe?g|png|webp))$/i.exec(art.src)?.[1]
    : undefined;
  const image = path ? { src: new URL(path, appBase).href, alt: copy(art.alt, 160) ?? '' } : null;
  return { title, body, cta, image };
}

interface PresenterOptions {
  /** Trusted app directory, e.g. new URL(import.meta.env.BASE_URL, location.origin). */
  appBase: URL;
  /** An idle title/club boundary only. Report unavailable during prompts, loading and match play. */
  surface: () => AnnouncementSurface;
  openAction: (action: AnnouncementAction) => void;
  openLink: (url: string) => void;
  /** For tests or hosts without browser session storage; never use the career save store. */
  sessionStore?: Pick<Storage, 'getItem' | 'setItem'>;
}

const shownInDocument = new WeakSet<Document>();

export function createAnnouncementPresenter(options: PresenterOptions): {
  show: (input: unknown) => boolean;
  surfaceChanged: () => void;
} {
  let current: { backdrop: HTMLElement; surface: AnnouncementSurface } | null = null;
  const portrait = window.matchMedia?.(PORTRAIT_QUERY);
  const availableSurface = (): AnnouncementSurface => portrait?.matches ? 'unavailable' : options.surface();
  const storage = (): Pick<Storage, 'getItem' | 'setItem'> => options.sessionStore ?? window.sessionStorage;

  const surfaceChanged = (): void => {
    if (current?.backdrop.isConnected && availableSurface() !== current.surface) closeModal();
  };

  function show(input: unknown): boolean {
    surfaceChanged();
    const surface = availableSurface();
    if ((surface !== 'title' && surface !== 'between-matches') || shownInDocument.has(document) || dialogOpen() || activeScreen()) return false;
    try { if (storage().getItem(ANNOUNCEMENT_SEEN_KEY) === '1') return false; } catch { /* storage can be disabled */ }
    if (options.appBase.origin !== window.location.origin || !options.appBase.pathname.endsWith('/')) return false;
    const message = readAnnouncement(input, options.appBase);
    if (!message || (surface === 'title' && message.cta.kind === 'action' && message.cta.action !== 'settings')) return false;

    ensureStyles();
    const opener = document.activeElement;
    const close = button('✕', () => closeModal(), { class: 'nrl-announcement-close' });
    close.setAttribute('aria-label', 'Close announcement');
    const primary = button(message.cta.label, () => {
      if (!current?.backdrop.isConnected) return;
      const stillHere = availableSurface() === surface;
      closeModal();
      if (!stillHere) return;
      if (message.cta.kind === 'action') options.openAction(message.cta.action);
      else options.openLink(message.cta.url);
    }, { class: 'nrl-btn-primary' });
    const title = el('h2', { text: message.title, attrs: { id: TITLE_ID } });
    const body = el('p', { text: message.body, attrs: { id: BODY_ID } });
    const details = el('div', { class: 'nrl-announcement-details', attrs: { tabindex: '0' } });
    if (message.image) {
      const image = el('img', { attrs: { alt: message.image.alt, referrerpolicy: 'no-referrer' } });
      image.addEventListener('error', () => image.remove(), { once: true });
      image.setAttribute('src', message.image.src);
      details.append(image);
    }
    details.append(body);
    const content = el('section', {
      class: 'nrl-announcement',
      attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': TITLE_ID, 'aria-describedby': BODY_ID },
    }, el('header', {}, title, close), details, el('footer', {}, primary));

    const tabOrder = [close, details, primary];
    content.addEventListener('keydown', event => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        closeModal();
      } else if (event.key === 'Tab') {
        event.preventDefault();
        const i = tabOrder.findIndex(node => node === document.activeElement);
        const next = i === -1 ? (event.shiftKey ? tabOrder.length - 1 : 0)
          : (i + (event.shiftKey ? -1 : 1) + tabOrder.length) % tabOrder.length;
        tabOrder[next]!.focus();
      }
    });

    const locked: HTMLElement[] = [];
    const backdrop = openModal(content, {
      class: 'nrl-announcement-modal',
      restoreFocus: false,
      onRemove: () => {
        current = null;
        portrait?.removeEventListener('change', surfaceChanged);
        for (const node of locked) node.removeAttribute('inert');
        if (availableSurface() === surface && opener instanceof HTMLElement && opener.isConnected) opener.focus();
      },
    });
    backdrop.classList.add('nrl-announcement-backdrop');
    current = { backdrop, surface };
    portrait?.addEventListener('change', surfaceChanged);
    for (const node of [document.getElementById('game-root'), ...Array.from(getRoot().children)]) {
      if (node instanceof HTMLElement && node !== backdrop && !node.hasAttribute('inert')) {
        node.setAttribute('inert', '');
        locked.push(node);
      }
    }
    shownInDocument.add(document);
    try { storage().setItem(ANNOUNCEMENT_SEEN_KEY, '1'); } catch { /* still once in this document */ }
    close.focus();
    return true;
  }

  return { show, surfaceChanged };
}

function ensureStyles(): void {
  if (document.getElementById('nrl-announcement-styles')) return;
  const style = el('style', { text: CSS });
  style.id = 'nrl-announcement-styles';
  document.head.appendChild(style);
}

const CSS = `
.nrl-announcement-backdrop {
  padding: calc(12px + var(--nrl-safe-t)) calc(12px + var(--nrl-safe-r))
    calc(12px + var(--nrl-safe-b)) calc(12px + var(--nrl-safe-l));
}
.nrl-modal.nrl-announcement-modal {
  width: min(30rem, 100%);
  max-width: none;
  max-height: min(85vh, 100%);
  max-height: min(85dvh, 100%);
  display: flex;
  overflow: hidden;
}
.nrl-announcement {
  width: 100%; min-height: 0; min-width: 0;
  display: flex; flex-direction: column; gap: 10px; overflow-wrap: anywhere;
}
.nrl-announcement header {
  display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 12px; align-items: start;
}
.nrl-announcement h2 { margin: 8px 0 0; }
.nrl-announcement-details {
  min-height: 0; overflow: auto; overscroll-behavior: contain;
  color: var(--nrl-text-2); line-height: 1.45; white-space: pre-wrap;
}
.nrl-announcement-details:focus-visible { outline: 2px solid var(--nrl-accent); outline-offset: -2px; }
.nrl-announcement-details p { margin: 0; }
.nrl-announcement-details img {
  display: block; width: 100%; max-height: min(25vh, 180px); object-fit: contain;
  margin-bottom: 10px; border-radius: 10px; background: var(--nrl-panel);
}
/* 46px stays above the 44px touch floor while the shared pop animates. */
.nrl-announcement .nrl-btn { min-width: 46px; min-height: 46px; }
.nrl-announcement .nrl-announcement-close { width: 46px; padding: 0; }
.nrl-announcement footer { display: flex; justify-content: flex-end; }
.nrl-announcement footer .nrl-btn { white-space: normal; overflow-wrap: anywhere; max-width: 100%; }
`;
