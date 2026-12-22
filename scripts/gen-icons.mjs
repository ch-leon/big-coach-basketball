// scripts/gen-icons.mjs — BAK-204 (WU-16), #363
// Zero-dependency PNG icon generator. The art is src/art/appIcon.png (Leon's pitch, 18 Dec
// 2026); src/art/appIcon.ts keys out its near-black field and fits it to each size on the
// brand's app colour (src/brand.ts), so the icon, the launch screens and the loading screen
// share one colour. PNGs are read and written by scripts/lib/png.mjs with Node builtins only.
// Generates the PWA icons in public/icons and the Android launcher icons under
// android/app/src/main/res (#622). Also generates the 1024px RGB App Store icon and the
// iPhone launch screen under ios/App/App/Assets.xcassets (docs/specs/ios.md §2).
// The native assets are committed, so a checkout builds without running this script.
// Existing PNGs with the right dimensions, channel format and pixels are preserved.
//
// Run via the `predev`/`prebuild` npm scripts with vite-node (it reads the brand's
// TypeScript). `--dry-run` prints what it would write and writes nothing.

import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BRAND } from '../src/brand';
import { hexRgb, keyArt, placeArt } from '../src/art/appIcon';
import { decodePng, encodePng } from './lib/png.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUT_DIR = join(__dirname, '..', 'public', 'icons');
const RES_DIR = join(__dirname, '..', 'android', 'app', 'src', 'main', 'res');
const XCASSETS = join(__dirname, '..', 'ios', 'App', 'App', 'Assets.xcassets');
const ART = keyArt(decodePng(readFileSync(join(__dirname, '..', 'src', 'art', 'appIcon.png'))));
const DRY_RUN = process.argv.includes('--dry-run');

// How wide the pitch sits on each canvas. The pitch's far corners reach about 0.52 of its
// width from its centre. A full icon (PWA, legacy launcher, App Store) at 0.74 keeps them
// inside 0.39 of the size, within a maskable icon's 0.4 safe circle. Adaptive icons are
// masked to the middle 66 of 108dp, a circle of radius 0.305 at its tightest, so the
// foreground's pitch is 0.56 wide (0.29). The iPhone launch image is the pitch alone.
const FULL = 0.74;
const ADAPTIVE = 0.56;
const LAUNCH = 0.95;

/** The icon on the app colour. */
const fullIcon = (size) => placeArt(ART, size, FULL, BRAND.colors.app);

function readExisting(path) {
  try {
    return readFileSync(path);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}

function matchesIcon(png, size, rgba, opaque) {
  // Check dimensions and the original color type before decoding RGB to RGBA.
  if (!png || png.length < 33 || png.readUInt32BE(16) !== size || png.readUInt32BE(20) !== size ||
    png[25] !== (opaque ? 2 : 6)) return false;
  try {
    return Buffer.compare(decodePng(png).rgba, rgba) === 0;
  } catch {
    return false; // A malformed PNG must be regenerated even if its header matches.
  }
}

function writeOutput(path, data) {
  if (!DRY_RUN) {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, data);
  }
}

function writeText(path, text) {
  if (!DRY_RUN && readExisting(path)?.toString('utf8') !== text) writeOutput(path, text);
}

function writeIcon(path, size, rgba, opaque = false, showHash = false) {
  const existing = DRY_RUN ? undefined : readExisting(path);
  const unchanged = matchesIcon(existing, size, rgba, opaque);
  const png = unchanged ? existing : encodePng(size, size, rgba, opaque);
  if (!unchanged) writeOutput(path, png);
  const action = DRY_RUN ? 'would write' : unchanged ? 'unchanged' : 'wrote';
  const hash = showHash ? `, sha256 ${createHash('sha256').update(png).digest('hex').slice(0, 12)}` : '';
  console.log(`[gen-icons] ${action} ${path} (${png.length} bytes${hash})`);
}

console.log(`[gen-icons] ${BRAND.name}: field ${BRAND.colors.app}, art ${ART.width}x${ART.height}`);
for (const size of [192, 512]) {
  writeIcon(join(OUT_DIR, `icon-${size}.png`), size, fullIcon(size), false, true);
}

// --- Android launcher icons (#622) ---
// Legacy icons are 48dp, the adaptive foreground is 108dp; density buckets scale both.
const DENSITIES = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };

/** The icon with everything outside a circle made transparent (a one-pixel soft edge). */
function roundIcon(size, rgba) {
  const out = Uint8Array.from(rgba);
  const c = size / 2;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const d = Math.hypot(x + 0.5 - c, y + 0.5 - c);
      const cover = Math.min(1, Math.max(0, c - d));
      out[(y * size + x) * 4 + 3] = Math.round(255 * cover);
    }
  }
  return out;
}

if (existsSync(RES_DIR)) {
  for (const [density, scale] of Object.entries(DENSITIES)) {
    const dir = join(RES_DIR, `mipmap-${density}`);
    const legacy = Math.round(48 * scale);
    const square = fullIcon(legacy);
    writeIcon(join(dir, 'ic_launcher.png'), legacy, square);
    writeIcon(join(dir, 'ic_launcher_round.png'), legacy, roundIcon(legacy, square));
    const adaptive = Math.round(108 * scale);
    // The pitch alone: the adaptive background is the app colour (below).
    writeIcon(join(dir, 'ic_launcher_foreground.png'), adaptive, placeArt(ART, adaptive, ADAPTIVE, null));
  }
  // The adaptive icon's background colour; the launch screen reads it too.
  const xml = `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">${BRAND.colors.app}</color>\n</resources>\n`;
  writeText(join(RES_DIR, 'values', 'ic_launcher_background.xml'), xml);
}

// --- iPhone app icon and launch screen (docs/specs/ios.md §2) ---
// One 1024px icon, opaque: App Store Connect rejects an icon with an alpha channel. The
// launch screen (ios/App/App/Base.lproj/LaunchScreen.storyboard) is the field colour with
// the pitch centred in a 160pt square, as Android's splash is the field colour with its foreground.
const LAUNCH_PT = 160;

if (existsSync(XCASSETS)) {
  writeIcon(join(XCASSETS, 'AppIcon.appiconset', 'AppIcon-512@2x.png'), 1024, fullIcon(1024), true);
  for (const scale of [1, 2, 3]) {
    const size = LAUNCH_PT * scale;
    writeIcon(join(XCASSETS, 'Splash.imageset', `splash@${scale}x.png`), size, placeArt(ART, size, LAUNCH, null));
  }
  // The launch screen's background, a named colour the storyboard reads; tests/brand.test.ts pins it.
  const [r, g, b] = hexRgb(BRAND.colors.app).map((n) => `0x${n.toString(16).padStart(2, '0').toUpperCase()}`);
  const colorset = {
    colors: [{ color: { 'color-space': 'srgb', components: { alpha: '1.000', red: r, green: g, blue: b } }, idiom: 'universal' }],
    info: { author: 'xcode', version: 1 },
  };
  writeText(join(XCASSETS, 'LaunchBackground.colorset', 'Contents.json'), `${JSON.stringify(colorset, null, 2)}\n`);
}
