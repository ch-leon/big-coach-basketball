# Deployment: dev and prod

**Where it stands (11 Dec 2026):** dev is live. No release tag has been pushed yet, so prod
(https://play.straightcooked.com, also https://nrl-sim.pages.dev) is still empty. The first release, `v1.0.0`, is cut when Leon
says a build is locked in; until then nobody tags.

The web game has two Cloudflare Pages sites, both fed from GitHub Actions by Direct Upload
(Cloudflare never reads the repo itself):

| | Dev | Prod |
|---|---|---|
| Address | https://nrl-sim-dev.pages.dev | https://play.straightcooked.com (also https://nrl-sim.pages.dev) |
| Cloudflare Pages project | `nrl-sim-dev` | `nrl-sim` |
| Updates when | every push to `main` (every merged PR) | a release tag `vX.Y.Z` is pushed, or Leon runs it by hand |
| Workflow | `.github/workflows/deploy-dev.yml` | `.github/workflows/deploy-prod.yml` |
| Developer settings | available: five quick taps on the title logo | **off**: switched off in the build, no way in |
| Who it's for | day-to-day play-testing | real players |

Both are built with base `/` (each site is served from the root of its own address).

The other builds, and which of them a `vX.Y.Z` tag touches (only the Play bundle):

- `pages.yml` publishes `main` to https://ch-leon.github.io/nrl-sim/ (base `/nrl-sim/`),
  the original play-test address, on every push to `main` or a manual run.
- `android-apk.yml` builds the sideloadable Android test APK, "Big Coach (Test)"
  (`au.straightcooked.bigrugbycoach.test`), debug-signed, and attaches it to the
  `android-test-latest` pre-release on every push to `main` or a manual run
  (docs/android-test-build.md). On pull requests it runs only when the Android side
  changes (`android/**`, `capacitor.config.ts`, `android-apk.yml`, `android-aab.yml`), and
  then also checks the unsigned Play bundle builds; game-only PRs skip it.
- `android-aab.yml` builds the Play Store App Bundle (`au.straightcooked.bigrugbycoach`),
  signed with the upload key from the repo secrets `ANDROID_UPLOAD_*`, and uploads it as
  the `nrl-sim-play-aab` artifact for the Play Console closed test (#940,
  docs/android-test-build.md). It runs only when asked: by hand (Actions → "Android release
  bundle (Play)" → Run workflow) or on a `vX.Y.Z` release tag, which builds the tagged
  commit with versionName set from the tag. It no longer runs on every push to `main`. The
  `closed_test` input builds the free, no-analytics closed-testing bundle (`NRL_CLOSED_TEST=1`,
  native builds only; docs/android-test-build.md). Off by default.

## What a prod build switches off

`deploy-prod.yml` builds with `VITE_DEV_SETTINGS=0` and `VITE_RELEASE=1`
(src/labs/flags.ts). The code is still in the bundle, but nothing can reach it. In that build:

- Developer settings never appear: the logo taps do nothing, `?labs=1` is ignored, and a
  stored Developer settings value or playtest career on that browser is ignored.
- Experiments, overrides, the field length choice and spoken commentary all stay at their
  defaults.
- The developer pages `#lab` (match sim lab) and `#artlab` open the normal game instead,
  and `?e2e` installs none of the test hooks.

## Cutting a release

1. Make sure `main` is green and the dev site plays the way you want: the commit at the
   top of `main` is what the tag will ship.
   Check `public/privacy.html` still reads right (contact: support@straightcooked.com).
   Add this version's [changelog entry](#release-notes) on `main` before tagging. Match
   the tag to the web, Android and iOS marketing versions and review the exported store text.
2. Tag it and push the tag:

   ```bash
   git checkout main && git pull
   git tag v1.0.0
   git push origin v1.0.0
   ```

   Or on GitHub: Releases > Draft a new release > choose a new tag `v1.0.0` on `main` >
   Publish. Publishing creates the tag, which starts the same workflow (the workflow then
   leaves that Release as it is).
3. Watch Actions > **Deploy prod (Cloudflare Pages)**. It builds that exact commit,
   deploys it to https://nrl-sim.pages.dev and creates the GitHub Release for the tag with
   auto-generated notes (the PRs merged since the last tag).

Version numbers: `v1.0.0` for the first launch; bump the last number for fixes (`v1.0.1`),
the middle one for new features (`v1.1.0`). Tags must be plain `vX.Y.Z`: a suffixed tag
such as `v1.1.0-rc.1` is refused and never reaches prod (try release candidates on dev).

Tagging also builds the signed Play bundle (`android-aab.yml`, versionName from the tag) as a
run artifact; uploading it to Play is still done by hand, and the iPhone app is its own
process (docs/android-test-build.md, docs/ios-test-build.md).

## Release notes

Write release notes once in [`src/content/changelog.json`](../src/content/changelog.json).
Entries are newest first. Each has a plain `version` (no `v` prefix), a release `date`
(`YYYY-MM-DD`), and `bullets` with three or four short lines written for players. Optional
`details` provide more context for the in-game history. The seeded `1.0.0` date is
provisional; confirm it and the feature wording before tagging the first release.

Keep `package.json`, the root package versions in `package-lock.json`, Android's
`versionName` and iOS's `MARKETING_VERSION` aligned with the newest entry. Build numbers
are tracked separately. The release tests check these versions and the entry format.

```bash
npm run --silent release-notes -- 1.0.0 --store play
npm run --silent release-notes -- 1.0.0 --store app-store
```

Each command prints paste-ready plain text and fails for an unknown version or text over
the relevant character limit (500 for Google Play, 4,000 for the App Store). Omit
`--store` to preview both. The optional in-game details do not go in the store text.

The [What's new card](specs/whats-new.md) uses the same source. GitHub release notes are still
generated from merged PRs; this change does not touch the release workflow.

## Checking a deploy worked

Dev, after a merge to `main`:

- Actions > **Deploy dev (Cloudflare Pages)** has a green run for that commit
  (`gh run list --repo ch-leon/nrl-sim --workflow deploy-dev.yml --limit 3`). A newer push
  cancels an older dev deploy still running, so a cancelled run is normal.
- https://nrl-sim-dev.pages.dev loads, and five quick taps on the title logo show
  "Developer settings unlocked" (on a device that has already unlocked them, the taps do
  nothing and the Developer settings entry is already in Settings).

Prod, after pushing a tag:

- Actions > **Deploy prod (Cloudflare Pages)** has a green run for the tag
  (`gh run list --repo ch-leon/nrl-sim --workflow deploy-prod.yml --limit 3`). A red
  **Check the tag** step means the tag wasn't plain `vX.Y.Z` and nothing was deployed.
- The GitHub Release for the tag exists (`gh release view v1.0.0 --repo ch-leon/nrl-sim`).
- In Cloudflare (Workers & Pages > `nrl-sim` > Deployments) the newest deployment carries
  the tag as its message and the tag's commit.
- https://nrl-sim.pages.dev loads the new build (an installed copy shows the update bar
  first), and five taps on the title logo do nothing: Developer settings are off.
- Actions > **Android release bundle (Play)** has a green run for the tag, with the
  `nrl-sim-play-aab` artifact to upload to Play if this release goes to the store too.
- Update the **Where it stands** line at the top of this page with the new version.

## Rolling back

Prod always shows the last tag that was deployed. To go back:

- **Redeploy an older tag:** Actions > Deploy prod (Cloudflare Pages) > Run workflow >
  tag `v1.0.0` (the good one). It rebuilds that tag and publishes it; its existing
  Release is left alone.
- **Or in Cloudflare:** dashboard > Workers & Pages > `nrl-sim` > Deployments > pick an
  older deployment > Rollback. This is instant (no rebuild).
- **Then fix forward:** fix on `main`, check it on dev, and tag a new version (`v1.0.1`).
  Don't move or reuse a tag that has already shipped.

Players with the installed web app get the new (or rolled-back) build through the update
bar: it waits for them to tap Reload, so nobody is swapped mid-match.

## Saves are tied to each address

The game saves in the browser's storage, which belongs to the web address. So
**github.io, dev and prod each have their own separate saves**: a career on
https://ch-leon.github.io/nrl-sim/ does not appear on the dev site or on prod, and the same
phone can have different careers on each. Testers' dev careers never touch players' prod
careers.

To move a career between them, use the game's own save file: **Settings > Export save** on
the old address downloads it, and **Import save** on the title screen of the new address
loads it into a free slot.

## Secrets and setup (one-off, already done)

- Cloudflare account (Leon's), projects `nrl-sim-dev` and `nrl-sim` (Direct Upload,
  production branch `main`).
- Repo secrets: `CLOUDFLARE_API_TOKEN` (a token limited to Account > Cloudflare Pages: Edit
  on that account) and `CLOUDFLARE_ACCOUNT_ID`. If the token is ever revoked or expires,
  make a new one with the same single permission and replace the secret
  (`gh secret set CLOUDFLARE_API_TOKEN --repo ch-leon/nrl-sim`).
- `POSTHOG_PROJECT_TOKEN`: the PostHog public project token (`phc_…`), see Analytics below.
  It is public by design (it ships inside the game), so it is not a risk, but it lives in the
  repo secrets so a new project is one command: `gh secret set POSTHOG_PROJECT_TOKEN --repo ch-leon/nrl-sim`.

## Custom domain: play.straightcooked.com

Prod's own address is https://play.straightcooked.com (11 Dec 2026). It is a custom domain on
the `nrl-sim` Pages project, with a proxied DNS record `play` (CNAME to `nrl-sim.pages.dev`) in
the `straightcooked.com` zone, which is in the same Cloudflare account. Nothing else in that
zone was touched: the studio's marketing site on `straightcooked.com` and `www` is a separate
site. The workflows don't change (they deploy to the project, and Cloudflare serves the project
on both addresses). `nrl-sim.pages.dev` keeps working.

- The game needs base `/` there, and prod is built with it already (no `BASE_PATH`), so there
  is nothing to configure. The web manifest and service worker use relative paths and the
  game has no canonical URL tag, so no code or file mentions the address, except the privacy
  link the Android app opens (`src/ui/privacyLink.ts`).
- Dev stays on `nrl-sim-dev.pages.dev` and github.io on its own address.
- A new address starts with empty saves (see above). Prod has no players yet, so nothing is lost.
- Prod is empty until the first release tag, so the address shows nothing until then.

## Analytics (PostHog EU, anonymous)

The game sends a short list of anonymous events (src/analytics/events.ts) to PostHog's EU
cloud: project "Big Coach - Rugby League" (id 339394, EU, cookieless counting on, IPs
discarded). The behaviour is in `src/analytics/` (#450): cookieless, no accounts or person
profiles, no free text or names, off for Do Not Track and Global Privacy Control, and off
on the match lab, Developer settings sessions, automated browsers and without a key. Without
`VITE_POSTHOG_KEY` (a build with no secret, a fork's PR, local work) analytics is simply off
and nothing breaks.

Which builds send, and how they are tagged. Every event carries `app_env` (src/analytics/appEnv.ts),
stamped by the workflow through `VITE_APP_ENV`, plus `platform` (`web` or `android`) and
`app_build`:

| Build | Workflow | `app_env` | Real players? |
|---|---|---|---|
| Prod web, https://play.straightcooked.com | `deploy-prod.yml` | `prod` | yes |
| Play Store app (the signed bundle) | `android-aab.yml` | `android-play` | yes |
| Dev web, https://nrl-sim-dev.pages.dev | `deploy-dev.yml` | `dev` | no, testers |
| github.io play-test | `pages.yml` | `pages` | no, testers |
| Sideloaded test APK | `android-apk.yml` | `android-test` | no, testers |
| Anything built by hand | none | `local` | no |

Test traffic goes to the same PostHog project on purpose: one place to look, and it shows the
analytics works before launch. Filter it out with `app_env` is one of `prod` and
`android-play`. (A session with a Developer settings override switched on sends nothing, and the
automated test runs send nothing.) Note that `android-play` is every build of the Play Store
app, closed-testing testers included, until the app goes public: tell testers apart by
`app_build` (the build date) or by date. CI builds (`ci.yml`) have no key, so they send nothing.

Error reports use the same guard and tags: unhandled JavaScript errors (#548) and handled game
failures such as a save that could not be written or read (#1663). They can start on the title
screen, before a career. What is sent, the probe for checking it (`?analytics-probe=handled`) and
what is not covered are in [docs/qa/posthog-error-reporting.md](qa/posthog-error-reporting.md).
Repeat the probe on prod in the first release's smoke test.

To change the key, replace the secret; the next build of each workflow picks it up. PostHog is
configured to count visitors with its stateless daily hash (project setting "cookieless
server hash mode"); if that setting is switched off, PostHog drops the game's events.

## Privacy policy

`public/privacy.html` is the game's privacy page (#455), served at the root of every web
address: https://play.straightcooked.com/privacy, https://nrl-sim-dev.pages.dev/privacy and
https://ch-leon.github.io/nrl-sim/privacy.html. That is the address to give Google Play
Console. Settings has a "Privacy policy" link (the apps open the play.straightcooked.com copy, which
exists once the first release tag is pushed; until then use https://nrl-sim-dev.pages.dev/privacy
if a store form needs a working address). The privacy contact is support@straightcooked.com, a
Cloudflare Email Routing address on the straightcooked.com zone that forwards to Leon's own inbox
(the destination is set in Cloudflare only and never written in the repo).
The apps have no analytics opt-out switch yet (the page says so); the web build honours Do Not
Track and Global Privacy Control.
If the analytics changes (a new event, a new service, push, sign-up, paid features), update
that page in the same PR, and the studio's own privacy page on straightcooked.com.

## Store apps for launch (not started)

Prod covers the web game only. Real Android and iOS apps need, first:

- the final app name and app id. Android is settled: "Big Coach"
  (`au.straightcooked.bigrugbycoach`, #940; the debug test APK is "Big Coach (Test)").
  iOS is still "Big Coach" (`au.com.supercooked.bigrugbycoach.dev`) on the free team, and
  docs/ios-test-build.md proposes `au.com.supercooked.bigrugbycoach` as the real iOS id;
- the Android upload key is done (#940): repo secrets `ANDROID_UPLOAD_*`, used by `android-aab.yml` (the test APK still uses the debug key);
- a paid Apple Developer account (the iOS test build uses a free team, docs/ios-test-build.md);
- a Google Play developer account on a non-personal Google account, ideally under Leon's ABN.

## Follow-ups

- The GitHub Release body can use the shared changelog later. This is optional, requires
  Leon's approval, and would touch the release workflow.

- GitHub warns that `actions/checkout@v4`, `actions/setup-node@v4` and
  `cloudflare/wrangler-action@v3` run on a Node version GitHub is retiring. Bumping them to
  their next major versions is a `.github` change, so it waits for Leon's OK. Check the
  other pinned actions at the same time (`setup-java`, `setup-android`, `upload-artifact`
  and the GitHub Pages actions), which may get the same warning.
