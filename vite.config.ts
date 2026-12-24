/// <reference types="vitest" />
import { execSync } from 'node:child_process';
import { basename, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { formatBuildLabel } from './src/ui/buildInfo';
import { claudeDirIgnored } from './src/utils/devWatch';
import { minifyCssConsts } from './src/utils/cssMinify';
import { PWA_MANIFEST, brandIndexHtml } from './src/brandBuild';
import { resolveMatchPreview } from './src/match/preview';
import { platformFromEnv } from './src/platform';

// BAK-204 (WU-16): installable, offline-capable PWA via generateSW.
// The Phaser chunk is large, so the Workbox precache size cap is raised to ~6MB.
// devOptions stays disabled so `vite`/`vitest` never register a SW or cache churn.
// GitHub Pages serves the site from /<repo>/ (GitHub #76): CI sets BASE_PATH
// for that build only, so `npm run dev`, tests and the root build stay at '/'.
//
// The native Android wrap (#89, capacitor.config.ts) builds with NRL_NATIVE=1. That
// build is served from inside the APK, so base is always '/' (never the Pages
// sub-path), the PWA service worker is turned off so a stale cache can never shadow
// the bundled build, and no source maps are emitted (docs/android-test-build.md).
// The iPhone app is the same native build with NRL_PLATFORM=ios (docs/ios-test-build.md);
// src/platform.ts reads which one it is from __NRL_PLATFORM__.
const native = process.env.NRL_NATIVE === '1';
// NRL_PLATFORM without NRL_NATIVE=1 throws, by design: a web build can't be labelled an app.
const platform = platformFromEnv(process.env);
const matchPreview = resolveMatchPreview(process.env.NRL_MATCH_PREVIEW_LENGTH);
// Set before Vite loads .env files and snapshots import.meta.env (including whole-object reads).
const closedTest = native && process.env.NRL_CLOSED_TEST === '1';
if (closedTest) {
  Object.assign(process.env, {
    VITE_POSTHOG_KEY: '', VITE_COMMERCIAL: '0', VITE_WEB_CHECKOUT_URL: '',
    VITE_RELEASE: '1', VITE_DEV_SETTINGS: '0',
  });
}
const base = native ? '/' : (process.env.BASE_PATH ?? '/');

// Build label (N7, GitHub #181): the date and the short SHA of the commit being
// built, shown on the title screen and in the Guide so a phone can tell which
// deploy it is on. `git` first; GITHUB_SHA when there is no checkout to ask;
// `local` otherwise.
function shortSha(): string | null {
  try {
    const out = execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
    if (out) return out;
  } catch {
    // Not a git checkout (a tarball build).
  }
  const env = process.env.GITHUB_SHA;
  return env ? env.slice(0, 7) : null;
}
const BUILD_LABEL = formatBuildLabel(new Date(), shortSha());

// #400: the build's Phaser is src/vendor/phaser-slim.js, Phaser's own source cut to
// what the game draws with (no physics, tilemaps, tweens or Phaser sound), not the
// package's prebuilt full bundle. Phaser's source asks its build for these flags as
// `typeof FLAG`, which a `define` cannot replace, so a small transform sets them the
// way Phaser's own dist config does: both renderers (Phaser.AUTO), and no 3D
// camera, Facebook Instant Games, WebGL debug, experimental code or sound manager
// (src/fx/audio.ts plays its own WebAudio). Build only: the dev server and vitest
// keep the full package build, so nothing there changes.
const PHASER_FLAGS: Record<string, boolean> = {
  CANVAS_RENDERER: true,
  WEBGL_RENDERER: true,
  WEBGL_DEBUG: false,
  EXPERIMENTAL: false,
  PLUGIN_3D: false,
  PLUGIN_CAMERA3D: false,
  PLUGIN_FBINSTANT: false,
  FEATURE_SOUND: false,
};
/** A chunk that exists only for the iOS app: the plugins' code, or the module that loads them. */
function capacitorChunk(chunk: { name: string; moduleIds: readonly string[] }): boolean {
  return chunk.name === 'capacitorFiles' || chunk.moduleIds.some((id) => /[\\/]node_modules[\\/]@capacitor[\\/]/.test(id));
}

const WORKER_PREFIX = '\0nrl-worker-url:';
const sharedWorkers = new Set([
  'src/systems/matchWorker.ts',
  'src/art/match/artWorker.ts',
  'src/labs/art/trial/strideWorker.ts',
].map(path => fileURLToPath(new URL(path, import.meta.url))));

const PHASER_SLIM = fileURLToPath(new URL('./src/vendor/phaser-slim.js', import.meta.url));

export default defineConfig(({ command }) => ({
  base,
  resolve: command === 'build' ? { alias: [{ find: /^phaser$/, replacement: PHASER_SLIM }] } : {},
  // No source maps in any build (the APK must not ship them, #89); this is Vite's
  // default, set here so the native build can never regress it.
  build: {
    // Keep the browser targets previously used by both web and native builds.
    target: ['es2020', 'edge88', 'firefox78', 'chrome87', 'safari14'],
    // Retain the previous Rollup handling of Phaser's conditional requires.
    commonjsOptions: { strictRequires: 'auto' },
    // Vite 7 strips inline notices by default; distribute dependency notices with every build.
    license: { fileName: 'licenses.md' },
    sourcemap: false,
    // The iOS app's Capacitor plugins (src/core/storage/capacitorFiles.ts and the
    // plugins' web fallbacks it pulls in) get a `capacitor-` name, so the PWA precache
    // below can leave exactly those chunks out.
    rollupOptions: { output: { chunkFileNames: (chunk) => capacitorChunk(chunk) ? 'assets/capacitor-[name]-[hash].js' : 'assets/[name]-[hash].js' } },
  },
  define: {
    __NRL_CLOSED_TEST__: JSON.stringify(closedTest),
    __NRL_BUILD__: JSON.stringify(BUILD_LABEL),
    // #89: src/fx/pwa.ts skips service-worker registration in the native app.
    __NRL_NATIVE__: JSON.stringify(native),
    // web, android or ios (src/platform.ts): analytics, entitlements and the store rules.
    __NRL_PLATFORM__: JSON.stringify(platform),
    __NRL_MATCH_PREVIEW__: JSON.stringify(matchPreview),
  },
  plugins: [
    // Emit these module workers in the page's graph. Rollup then shares the
    // simulation and painters instead of bundling a copy for each worker.
    // Dev and the obfuscated native build keep Vite's standard worker URLs.
    !native && {
      name: 'nrl-shared-workers',
      apply: 'build',
      enforce: 'pre',
      resolveId(source, importer) {
        if (!importer || !source.endsWith('?worker&url')) return null;
        const file = resolve(dirname(importer), source.slice(0, -'?worker&url'.length));
        return sharedWorkers.has(file) ? WORKER_PREFIX + file : null;
      },
      load(id) {
        if (!id.startsWith(WORKER_PREFIX)) return;
        const file = id.slice(WORKER_PREFIX.length);
        const ref = this.emitFile({ type: 'chunk', name: basename(file, '.ts'), id: file });
        return `export default import.meta.ROLLUP_FILE_URL_${ref};`;
      },
    },
    {
      name: 'nrl-phaser-build',
      apply: 'build',
      enforce: 'pre',
      transform(code, id) {
        if (!/[\\/]node_modules[\\/]phaser[\\/](src|plugins)[\\/]/.test(id)) return null;
        let built = code.replace(/typeof (\w+)/g, (m, flag: string) => (Object.hasOwn(PHASER_FLAGS, flag) ? String(PHASER_FLAGS[flag]) : m));
        if (/[\\/]renderer[\\/]webgl[\\/]PipelineManager\.js$/.test(id)) {
          // Phaser checks the game config at runtime. Remove the unused effect
          // pipeline imports and let Rollup discard their disabled setup branches.
          const edits = [
            ['var disablePreFX = this.game.config.disablePreFX;', 'var disablePreFX = true;'],
            ['var disablePostFX = this.game.config.disablePostFX;', 'var disablePostFX = true;'],
            ["var FX = require('./pipelines/fx');", 'var FX;'],
            ["var FX_CONST = require('../../fx/const');", 'var FX_CONST;'],
            ["var FXPipeline = require('./pipelines/FXPipeline');", 'var FXPipeline;'],
          ];
          for (const [original, replacement] of edits) {
            if (!built.includes(original)) this.error(`Update the slim Phaser PipelineManager build. Missing ${original}`);
            built = built.replace(original, replacement);
          }
        }
        return built === code ? null : { code: built, map: null };
      },
    },
    // The UI's stylesheets without their comments and indents (about 5 KB gzipped);
    // build only, so tests and the dev server read them as written.
    {
      name: 'nrl-css-minify',
      apply: 'build',
      transform(code, id) {
        if (!/[\\/]src[\\/]ui[\\/].*\.ts$/.test(id) || !code.includes('CSS = `')) return null;
        return { code: minifyCssConsts(code), map: null };
      },
    },
    // The brand (#363): index.html's %BRAND_*% placeholders, for the dev server and the build.
    {
      name: 'nrl-brand-html',
      transformIndexHtml: { order: 'pre', handler: (html) => brandIndexHtml(html) },
    },
    VitePWA({
      // #89: no service worker in the native Android or iPhone build. The APK ships the build
      // directly, so a SW would only add a second, cache-first copy that could go
      // stale; src/fx/pwa.ts also skips registration when __NRL_NATIVE__ is set.
      disable: native || matchPreview !== null,
      // 'prompt' (N7, #181): a new build waits for the player to tap Reload on
      // the update bar (src/fx/pwa.ts, src/ui/updatePrompt.ts) instead of
      // swapping itself in mid-session, which could reload a match in progress.
      registerType: 'prompt',
      strategies: 'generateSW',
      manifest: PWA_MANIFEST,
      workbox: {
        // The sound effects too: without them an installed game played offline is silent. The music and
        // commentary stay out: they are big, and the game reads fine without them.
        globPatterns: ['**/*.{js,css,html,png,woff2}', 'audio/sfx/*.m4a'],
        // The privacy page (public/privacy.html, #455) is its own page, not the game: a visit to
        // /privacy must show it, never the game's index.html fallback.
        navigateFallbackDenylist: [/\/privacy(?:\.html)?$/],
        // UK is fetched only for UK careers, including on installed AU builds.
        // The analytics SDK (#450) only when the build has a token and the title is done;
        // offline it simply stays off.
        // The iOS app's Capacitor chunks (named in build.rollupOptions above) load only
        // in the iOS app, which has no service worker, so the web precache stays as it was.
        globIgnores: ['**/uk-*.js', '**/posthogClient-*.js', '**/capacitor-*.js'],
        runtimeCaching: [{
          // Keep the URL hash so a new build can only load its own pack.
          urlPattern: ({ sameOrigin, url, request }) => {
            const assets = new URL('assets/', self.location.href).pathname;
            return sameOrigin && !url.search && (!request.destination || request.destination === 'script')
              && url.pathname.startsWith(assets) && /^uk-[\w-]+\.js$/.test(url.pathname.slice(assets.length));
          },
          handler: 'CacheFirst',
          options: {
            cacheName: `nrl-uk-pack-${base}`,
            expiration: { maxEntries: 4 },
            plugins: [{
              // Some hosts answer a missing chunk with the HTML shell and a 200.
              cacheWillUpdate: async ({ response }) => response.status === 200 && !response.redirected
                && /^(?:text|application)\/(?:java|ecma)script\b/i.test(response.headers.get('content-type') ?? '')
                ? response : null,
            }],
          },
        }],
        maximumFileSizeToCacheInBytes: 6_000_000,
      },
      devOptions: { enabled: false },
    }),
  ],
  // Claude sessions keep their worktrees in .claude/worktrees/; Vite full-reloads the page for
  // any tsconfig.json it sees change there, which restarted the game mid-match on the dev
  // server (tests/qa/devServerWatch.test.ts). Only this checkout's own .claude/: a checkout
  // that is itself one of those worktrees still watches its own files.
  server: { watch: { ignored: [claudeDirIgnored(fileURLToPath(new URL('.', import.meta.url)))] } },
  test: { globals: true, environment: 'node', include: ['tests/**/*.test.ts'] },
}));
