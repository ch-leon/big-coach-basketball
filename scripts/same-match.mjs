// scripts/same-match.mjs — plays the same 20 seeds in Node, Chromium and WebKit and checks that
// they are the same matches: every event, the last snapshot, and every tick in between, to the bit.
//
//   npm run same-match                          (Node and the Chromium that is here)
//   npm run same-match -- --engines node,chromium,webkit
//   npm run same-match -- --compare a.json b.json   (runs kept from two machines)
//
// A difference fails it and names the seed and the first tick that differs, with the Math functions
// the two engines round differently: the sim should use none of them (src/match/hoops/exact.ts).
// The run is kept in e2e-output/same-match/ (or E2E_OUT). On GitHub: fork-same-match.yml.
// Chromium is CHROMIUM_PATH, else /opt/pw-browsers/chromium, else Playwright's own; WebKit is Playwright's own.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { runInThisContext } from 'node:vm';
import * as playwright from 'playwright-core';
import { build } from 'vite';

const SEEDS = Array.from({ length: 20 }, (_, i) => i + 1);
const OUT = process.env.E2E_OUT ?? join('e2e-output', 'same-match');
const LOCAL_CHROMIUM = '/opt/pw-browsers/chromium';
const argv = process.argv.slice(2);

/** Every run against the first: what differs, in words. */
function compare(runs) {
  const [a, ...rest] = runs;
  const wrong = [];
  for (const b of rest) {
    const maths = Object.keys(a.loose).filter((k) => a.loose[k] !== b.loose[k]);
    console.log(`${a.name} and ${b.name} round differently: ${maths.join(', ') || 'none of the functions tried'}`);
    for (const [i, p] of a.played.entries()) {
      const q = b.played[i];
      const at = p.ticks.findIndex((h, t) => h !== q?.ticks[t]);
      if (q && at < 0 && p.ticks.length === q.ticks.length && p.events === q.events && p.final === q.final) continue;
      wrong.push(`seed ${p.seed} (${p.home} v ${p.away}): ${a.name} ${p.score}, ${b.name} ${q?.score ?? 'not played'}; ${at < 0 ? 'every tick\'s picture is the same but not its events or its length' : `first different at tick ${at + 1}`}`);
    }
  }
  return wrong;
}

async function run() {
  const at = argv.indexOf('--engines');
  const engines = (at < 0 ? 'node,chromium' : argv[at + 1] ?? '').split(',');
  mkdirSync(OUT, { recursive: true });
  await build({
    configFile: false, logLevel: 'warn', publicDir: false,
    build: { outDir: OUT, emptyOutDir: false, target: 'es2022', lib: { entry: resolve('scripts/same-match/play.ts'), name: 'Same', formats: ['iife'], fileName: () => 'play.js' } },
  });
  const code = readFileSync(join(OUT, 'play.js'), 'utf8');
  const runs = [];
  for (const engine of engines) {
    const from = Date.now();
    let made;
    if (engine === 'node') {
      runInThisContext(code);
      made = { version: process.version, loose: globalThis.Same.loose(), played: SEEDS.map(globalThis.Same.playSeed) };
    } else {
      const type = playwright[engine];
      if (!type) throw new Error(`No such browser: ${engine}`);
      const path = engine === 'chromium' ? process.env.CHROMIUM_PATH ?? (existsSync(LOCAL_CHROMIUM) ? LOCAL_CHROMIUM : undefined) : undefined;
      const browser = await type.launch(path ? { executablePath: path } : {});
      try {
        const page = await browser.newPage();
        await page.addScriptTag({ content: code });
        made = { version: browser.version(), ...(await page.evaluate((seeds) => ({ loose: window.Same.loose(), played: seeds.map(window.Same.playSeed) }), SEEDS)) };
      } finally {
        await browser.close();
      }
    }
    const name = `${engine} ${made.version} on ${process.platform}-${process.arch}`;
    runs.push({ name, ...made });
    console.log(`${name}: ${made.played.length} matches, ${made.played.reduce((n, p) => n + p.ticks.length, 0)} ticks, ${((Date.now() - from) / 1000).toFixed(1)} s`);
  }
  writeFileSync(join(OUT, `${process.platform}-${process.arch}.json`), JSON.stringify(runs));
  return runs;
}

const at = argv.indexOf('--compare');
const runs = at < 0 ? await run() : argv.slice(at + 1).flatMap((f) => JSON.parse(readFileSync(f, 'utf8')));
if (runs.length < 2) throw new Error('Nothing to compare: name two engines or two files');
const wrong = compare(runs);
for (const w of wrong) console.error(`DIFFERENT ${w}`);
if (wrong.length) process.exit(1);
console.log(`Same: ${runs[0].played.length} seeds, every event, every tick and the last snapshot, in ${runs.map((r) => r.name).join('; ')}`);
