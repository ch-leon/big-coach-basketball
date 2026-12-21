// Runtime content selection. Load before selecting; old saves always select AU.
// No state import here: config and the match/art workers also read these sections.
import { AU_PACK } from './au';
import type { ContentPack, LeagueShape, MatchRules, Vocabulary } from './pack';
import { isNativeApp } from '../platform';
export type { ContentPack } from './pack';
export { AU_PACK } from './au';

export const DEFAULT_PACK_ID = 'au';
const packs = new Map<string, ContentPack>([['au', AU_PACK]]);
let current = AU_PACK;
let ukLoading: Promise<void> | undefined;
const listeners = new Set<() => void>();

async function loadUkPack(): Promise<void> {
  const workers = import.meta.env.PROD && !isNativeApp() && typeof navigator !== 'undefined'
    ? navigator.serviceWorker : undefined;
  const firstLoad = workers && !workers.controller ? workers : undefined;
  const { UK_PACK, UK_PACK_URL } = await import('./uk');
  packs.set('uk', UK_PACK);
  // The first career can open before its page is controlled. Hand the URL to the
  // runtime route once the worker activates, without holding up the career.
  if (firstLoad) void firstLoad.ready.then(({ active }) => {
    active?.postMessage({ type: 'CACHE_URLS', payload: { urlsToCache: [UK_PACK_URL] } });
  }).catch(() => { /* Offline retention is best effort if worker storage is unavailable. */ });
}

/** AU never fetches the optional UK chunk. */
export async function preparePack(id: string = DEFAULT_PACK_ID): Promise<void> {
  if (id !== 'uk' || packs.has(id)) return;
  ukLoading ??= loadUkPack().catch((error: unknown) => { ukLoading = undefined; throw error; });
  await ukLoading;
}

/** Synchronous state replacement after the caller has prepared its content. */
export function selectPack(id?: string): void {
  const next = packs.get(id ?? 'au');
  if (id === 'uk' && !next) throw new Error('Prepare the UK content pack before loading this career');
  if (current === (next ?? AU_PACK)) return;
  current = next ?? AU_PACK;
  for (const listener of listeners) listener();
}

/** Keep legacy exported values live when a career is created or loaded. */
export function onPackChange(listener: () => void): void { listeners.add(listener); }
export function activePack(): ContentPack { return current; }
export function activeLeague(): LeagueShape { return current.league; }
export function activeRules(): MatchRules { return current.rules; }
export function activeVocab(): Vocabulary { return current.vocab; }
