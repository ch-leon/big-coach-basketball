// scripts/obfuscate-dist.mjs — APK-only hardening (#89).
//
// Runs after the native build (`npm run build:android`, with NRL_NATIVE=1) and
// before `npx cap sync android`, over the JS the APK ships (dist/assets/*.js);
// `npm run build:ios` runs it the same way. It renames identifiers everywhere and
// encodes the Worker chunks' string literals, so the bundle can't be read at a
// glance once pulled out of the app. This only deters casual inspection — it is NOT
// real protection (see docs/android-test-build.md).
//
// It is never run for the web or GitHub Pages build: those keep readable bundles.
// The perf budget's native run (`npm run e2e:perf -- --native`, #1708) runs it over
// its own build's assets: `node scripts/obfuscate-dist.mjs <assets dir>`.
//
// Settings are deliberately moderate. Every chunk gets identifier renaming;
// control-flow flattening and dead-code injection (which bloat the bundle and cost
// real FPS) are OFF, and renameGlobals stays OFF so the Web Worker entry points
// (self/onmessage/postMessage) keep working. The transform preserves behaviour, so
// the match sim stays deterministic and its fingerprints are unchanged.
//
// String hiding (a base64-encoded string array) is applied only to the Worker
// chunks — the match engine and the art generator, which hold the game's own logic
// and run off the main thread. The main-thread chunks (the index chunk with Phaser
// and the UI, plus the Guide and Match Lab chunks) get NO string array: it turns
// hot property reads in the render loop (Phaser's sprite batching, the player
// painters) into lookup calls and cost about 2× main-thread CPU in a live match on
// a phone-sized screen (#1708; see docs/android-test-build.md).

import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { join, dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import JavaScriptObfuscator from 'javascript-obfuscator';

const __dirname = dirname(fileURLToPath(import.meta.url));
// The assets folder: dist/assets unless another is given.
const ASSETS = process.argv[2] ? resolve(process.argv[2]) : join(__dirname, '..', 'dist', 'assets');

/** Moderate preset: name mangling, no control-flow/dead-code cost. String hiding is per chunk. */
const BASE = {
  compact: true,
  controlFlowFlattening: false,
  deadCodeInjection: false,
  identifierNamesGenerator: 'mangled-shuffled',
  renameGlobals: false,
  stringArray: false,
  splitStrings: false,
  numbersToExpressions: false,
  simplify: true,
  selfDefending: false,
  debugProtection: false,
  disableConsoleOutput: false,
  sourceMap: false,
  target: 'browser',
};

/** Vite names the worker chunks `<name>Worker-<hash>.js` (matchWorker, artWorker). */
const isWorkerChunk = (file) => /Worker-[^/]*\.js$/.test(file);

/** Worker chunks: base64-encoded string array. Main-thread chunks: no string array (#1708). */
const WORKER_STRINGS = {
  stringArray: true,
  stringArrayThreshold: 0.75,
  stringArrayRotate: true,
  stringArrayShuffle: true,
  stringArrayEncoding: ['base64'],
};

const optionsFor = (file) => (isWorkerChunk(file) ? { ...BASE, ...WORKER_STRINGS } : BASE);

const kib = (n) => (n / 1024).toFixed(1);

let files;
try {
  files = readdirSync(ASSETS).filter((f) => f.endsWith('.js'));
} catch {
  console.error(`obfuscate-dist: ${ASSETS} not found — run the native build first.`);
  process.exit(1);
}
if (files.length === 0) {
  console.error(`obfuscate-dist: no .js files in ${ASSETS} — nothing to obfuscate.`);
  process.exit(1);
}

let before = 0;
let after = 0;
console.log(`Obfuscating the APK JS (${relative(process.cwd(), ASSETS)}):`);
for (const f of files.sort()) {
  const p = join(ASSETS, f);
  const src = readFileSync(p, 'utf8');
  const out = JavaScriptObfuscator.obfuscate(src, optionsFor(f)).getObfuscatedCode();
  writeFileSync(p, out);
  before += Buffer.byteLength(src);
  after += Buffer.byteLength(out);
  console.log(`  ${f}: ${kib(Buffer.byteLength(src))} → ${kib(Buffer.byteLength(out))} KiB`);
}
const pct = (((after - before) / before) * 100).toFixed(1);
console.log(`APK JS total: ${kib(before)} → ${kib(after)} KiB (${pct >= 0 ? '+' : ''}${pct}%)`);
