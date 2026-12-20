import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PRIVACY_URL, privacyHref } from '../../src/ui/privacyLink';

// #455: the privacy page is public/privacy.html, linked from Settings.

describe('the Settings privacy link', () => {
  it('points beside the game on the web, whatever the base', () => {
    expect(privacyHref(false, '/')).toBe('/privacy.html');
    expect(privacyHref(false, '/nrl-sim/')).toBe('/nrl-sim/privacy.html');
    expect(privacyHref(false, '/nrl-sim')).toBe('/nrl-sim/privacy.html');
  });

  it('points at the live page in the apps', () => {
    expect(privacyHref(true, '/')).toBe(PRIVACY_URL);
    expect(PRIVACY_URL).toBe('https://straightcooked.com/privacy');
  });
});

describe('public/privacy.html', () => {
  const html = readFileSync('public/privacy.html', 'utf8');

  it('says what the game collects, where, and who it is not for', () => {
    for (const phrase of ['PostHog', 'EU', 'no accounts', 'no ads', "don't sell", 'under 13', 'Privacy Act', 'Effective 11 December 2026']) {
      expect(html.toLowerCase()).toContain(phrase.toLowerCase());
    }
  });

  it('has its privacy contact and no placeholder left', () => {
    expect(html).toContain('mailto:support@straightcooked.com');
    expect(html).not.toMatch(/TODO/);
    const addresses = [...new Set(html.match(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g) ?? [])];
    expect(addresses).toEqual(['support@straightcooked.com']);
  });

  it('is a plain page: no scripts, no outside styles, fonts or trackers', () => {
    expect(html).not.toMatch(/<script/i);
    expect(html).not.toMatch(/<link[^>]+rel=["']?stylesheet/i);
    expect(html).not.toMatch(/@import|url\(/i);
  });
});
