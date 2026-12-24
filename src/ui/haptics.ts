// src/ui/haptics.ts — a short buzz under a tap, on a phone that has one. No Phaser, no state:
// main.ts hands it the save's setting (wireHaptics), as it does the text size.
//
// Two ways to buzz, tried in order: the Capacitor Haptics plugin, when the native app is built
// with it (read off the bridge's global, so the web bundle carries no plugin code), then
// `navigator.vibrate` (Android browsers). iPhone Safari and desktops have neither, and there
// every call here is a quiet no-op. Nothing buzzes under prefers-reduced-motion or with
// Settings ▸ Vibration off. It never throws, and it is never a match event.
//
// Taps are felt from one listener on the document (listenForHaptics), which reads what was
// tapped from the classes the screens already use, so a new tab, card or primary button buzzes
// without any wiring of its own. Only what is not a tap on one of those calls haptic() itself.
import type { bus } from '../core/events';

/**
 * What a buzz says. `tap`: a tab, a segment or a card picked. `press`: a primary button or a
 * call made. `success`: something landed (a signing, a building). `warning`: the second tap of a
 * two-tap Sell or Release, or a week that would not play. The rest are BIFF's impacts
 * (match/biff/buzz.ts): a punch or tug you land, one you take, the heavy or counter of each,
 * a punch blocked either way, and a man put on the deck.
 */
export type Haptic = 'tap' | 'press' | 'success' | 'warning'
  | 'hit' | 'hurt' | 'bigHit' | 'bigHurt' | 'block' | 'knockdown';

/** `navigator.vibrate` patterns in ms (on, off, on). Short: a tick, not a ring. */
export const VIBRATE_PATTERNS: Readonly<Record<Haptic, number | readonly number[]>> = {
  tap: 8,
  press: 14,
  success: [12, 50, 20],
  warning: [24, 60, 24],
  block: 12,
  hit: 24,
  hurt: [20, 40, 20],
  bigHit: 55,
  bigHurt: [50, 40, 50],
  knockdown: [70, 50, 130],
};

/** The parts of @capacitor/haptics used here (its enums are these strings). */
interface HapticsPlugin {
  impact(options: { style: ImpactStyle }): Promise<void>;
  notification(options: { type: NotificationType }): Promise<void>;
  vibrate?(options: { duration: number }): Promise<void>;
}
type ImpactStyle = 'LIGHT' | 'MEDIUM' | 'HEAVY';
type NotificationType = 'SUCCESS' | 'WARNING' | 'ERROR';

/** The same buzzes through the plugin, whose impacts are single and whose notifications are not. */
const IMPACTS: Partial<Record<Haptic, ImpactStyle>> = { tap: 'LIGHT', press: 'MEDIUM', block: 'LIGHT', hit: 'MEDIUM', bigHit: 'HEAVY' };
const NOTIFICATIONS: Partial<Record<Haptic, NotificationType>> = { success: 'SUCCESS', hurt: 'WARNING', bigHurt: 'ERROR', knockdown: 'ERROR' };
const KNOCKDOWN_MS = 250;

function nativeBuzz(plugin: HapticsPlugin, kind: Haptic): Promise<void> {
  if (kind === 'knockdown' && typeof plugin.vibrate === 'function') return plugin.vibrate({ duration: KNOCKDOWN_MS });
  const style = IMPACTS[kind];
  return style ? plugin.impact({ style }) : plugin.notification({ type: NOTIFICATIONS[kind] ?? 'WARNING' });
}

interface CapacitorGlobal {
  isNativePlatform?: () => boolean;
  Plugins?: { Haptics?: Partial<HapticsPlugin> };
}

const capacitor = (): CapacitorGlobal | undefined => (globalThis as { Capacitor?: CapacitorGlobal }).Capacitor;

/** The native plugin, or null on the web and in an app built without it. */
function nativeHaptics(): HapticsPlugin | null {
  const cap = capacitor();
  if (!cap?.isNativePlatform?.()) return null;
  const plugin = cap.Plugins?.Haptics;
  return typeof plugin?.impact === 'function' && typeof plugin.notification === 'function' ? (plugin as HapticsPlugin) : null;
}

const canVibrate = (): boolean => typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';

function mediaMatches(query: string): boolean {
  return typeof matchMedia === 'function' && matchMedia(query).matches;
}

/**
 * Whether this device can be expected to buzz, for showing the Settings switch. Desktop Chrome
 * has `navigator.vibrate` but no motor, so the web needs a touch screen too; the native app
 * needs the plugin (its web view may not vibrate without the permission).
 */
export function hapticsAvailable(): boolean {
  try {
    if (capacitor()?.isNativePlatform?.()) return nativeHaptics() !== null;
    return canVibrate() && mediaMatches('(pointer: coarse)');
  } catch {
    return false;
  }
}

// Off until main.ts hands over the save's setting (wireHaptics), so the title screen, which is up
// before then, never buzzes against a saved Vibration off.
let enabled = false;

/** Settings ▸ Vibration: on unless the save says off (absent in every save from before it). */
export function setHapticsEnabled(saved: unknown): void {
  enabled = saved !== false;
}

/** Buzz. Returns whether a buzz was asked for; false when off, under reduced motion or with nothing to buzz. */
export function haptic(kind: Haptic): boolean {
  try {
    if (!enabled || mediaMatches('(prefers-reduced-motion: reduce)')) return false;
    const plugin = nativeHaptics();
    if (plugin) {
      void Promise.resolve(nativeBuzz(plugin, kind)).catch(() => {});
      return true;
    }
    if (!canVibrate()) return false;
    // Chrome logs an error for a vibrate before the page's first tap, so don't ask.
    if (navigator.userActivation?.hasBeenActive === false) return false;
    const pattern = VIBRATE_PATTERNS[kind];
    // Called on navigator, never as a loose function: that throws "Illegal invocation".
    return navigator.vibrate(typeof pattern === 'number' ? pattern : [...pattern]);
  } catch {
    return false;
  }
}

const CONTROL = 'button, [role="button"], .nrl-card-open';
const ARMED = '.nrl-btn-armed, [data-armed]';
const PRIMARY = '.nrl-btn-primary, .nrl-dock-advance, .nrl-title-btn-go';
/** Tabs and tiles, the segments inside a sheet, then cards and the rows that pick a player. */
const LIGHT = [
  '.nrl-dock-tabs > *', '.nrl-nav-sheet > *', '.nrl-gear *', '.nrl-seg > *',
  '.nrl-pcard', '.nrl-cardpart', '.nrl-event-choice', '.nrl-card-tray > *', '.nrl-card-open',
  '.nrl-lineup-row', '.nrl-lineup-tile', '.nrl-lineup-play', '.nrl-drills-player', '.nrl-kit-player', '.nrl-kit-swatch',
].join(', ');

/**
 * The buzz a tap on `target` gives, or null: read before the tap's own handlers run, so an armed
 * button is the one about to act, and the selected segment is one that does nothing. Pure.
 */
export function hapticFor(target: Element): Haptic | null {
  const control = target.closest(CONTROL);
  if (!control || control.matches(':disabled, [aria-disabled="true"]')) return null;
  if (control.matches(ARMED)) return 'warning';
  if (control.matches(PRIMARY)) return 'press';
  if (control.matches('.nrl-seg > [aria-pressed="true"]')) return null;
  return control.matches(LIGHT) ? 'tap' : null;
}

let listening = false;
/**
 * One click listener for every control above. Capturing, because a dialog stops its clicks from
 * bubbling to the document; click, not touchstart, so a scroll that starts on a card is silent.
 */
export function listenForHaptics(): void {
  if (listening || typeof document === 'undefined' || typeof document.addEventListener !== 'function') return;
  listening = true;
  document.addEventListener('click', (e) => {
    // detail 0 is a key press or a click from code; a mouse has nothing to feel.
    if (e.detail === 0 || (e as PointerEvent).pointerType === 'mouse') return;
    const kind = e.target instanceof Element ? hapticFor(e.target) : null;
    if (kind) haptic(kind);
  }, { capture: true, passive: true });
}

/** Follow the save's setting, and feel the few moments that are not themselves a tap. */
export function wireHaptics(events: Pick<typeof bus, 'on'>, settings: { haptics?: boolean }): void {
  setHapticsEnabled(settings.haptics);
  events.on('state:changed', (s) => setHapticsEnabled(s.settings.haptics));
  events.on('player:signed', () => { haptic('success'); });
  events.on('facility:placed', () => { haptic('success'); });
  events.on('week:blocked', () => { haptic('warning'); });
}
