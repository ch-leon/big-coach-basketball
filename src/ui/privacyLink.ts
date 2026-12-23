// src/ui/privacyLink.ts — the "Privacy policy" link in Settings (#455).
//
// The page itself is public/privacy.html, a plain page served beside the game. On the web the
// link is relative to wherever the game is served (BASE_URL), so it works on every deploy:
// the prod and dev sites (base '/') and the github.io play-test (base '/nrl-sim/'). The
// native apps carry their own copy of the page inside the app, but the policy a player should
// read (and the one the store listing links) is the live one, so there the link is the
// studio address. Keep both native links outside the game WebView.

import { isNativeApp } from '../platform';
import { el } from './dom';

/** The live policy: studio domain (docs/deployment.md). The Play listing links this. */
export const PRIVACY_URL = 'https://straightcooked.com/privacy';

/** Where the link goes: the live page in an app, the page beside the game on the web. */
export function privacyHref(native: boolean = isNativeApp(), base: string = import.meta.env.BASE_URL): string {
  return native ? PRIVACY_URL : `${base.endsWith('/') ? base : `${base}/`}privacy.html`;
}

/** The Settings row: a small muted link. */
export function privacyLink(): HTMLElement {
  const row = el('p', { class: 'nrl-settings-privacy' },
    el('a', { text: 'Privacy policy', attrs: { href: privacyHref(), target: '_blank', rel: 'noopener noreferrer', 'data-privacy-link': '' } }));
  if (isNativeApp()) {
    row.append(el('a', { text: 'Support', attrs: {
      href: 'https://straightcooked.com/support', target: '_blank', rel: 'noopener noreferrer', 'data-support-link': '',
    } }));
  }
  return row;
}
