# PostHog error reporting (#548, #1663)

How the game reports JavaScript errors and handled game failures to PostHog Error Tracking,
which builds send them, and how to check that they arrive. The code is in `src/analytics/`
(`index.ts`, `exceptions.ts`, `handledFailures.ts`) and `src/core/saveFailures.ts`; the
offline browser check is `npm run e2e:analytics` (`scripts/e2e-analytics.mjs`).

## Environments

Reports go to the same EU project as the anonymous events ([deployment.md](../deployment.md#analytics-posthog-eu-anonymous))
and carry the same `app_env`, `platform` and `app_build`. Filter Error Tracking on `app_env`:

| Build | `app_env` | Sends? |
|---|---|---|
| Prod web, https://play.straightcooked.com | `prod` | yes, once released (see "Production" below) |
| Dev web, https://nrl-sim-dev.pages.dev | `dev` | yes: the tester build, where reports are verified first |
| github.io play-test | `pages` | yes, unchanged (same guard as its events) |
| Play Store app | `android-play` | the JavaScript in the WebView, as for events; not yet verified there (see "Not covered") |
| Local work, `npm run dev`, vitest, CI, the match lab, Labs, `?e2e`, automated browsers, Do Not Track / GPC, a build with no or a non-public token | — | nothing: no SDK fetch, no request |

Alerts: one PostHog issue per stable fingerprint. For production, alert on new issues and spikes
with `app_env = prod` (and `android-play` once verified) and send repeat low-severity issues to
triage. For dev, surface reproducible blockers in tester triage, filtered to `app_env = dev`,
without notifying on every event. Use `app_build` and `platform` to compare releases.

## When reporting starts

- The guard (`src/analytics/config.ts`) is the same as for the events; nothing new can turn
  reporting on.
- Once the title screen is up, `startErrorReporting()` fetches the SDK chunk when the page goes
  idle, so errors and handled failures on the title and slot screens arrive before a career is
  chosen. No curated event goes before the title is done: `startAnalytics()` then reads the guard
  again (Labs may have been switched on at the title) and only then releases them.
- Until the SDK is up, reports wait in a short queue; when analytics is off they are dropped.
  No call throws into the game, and none reads or writes a save.

## What is captured

**Unhandled JavaScript errors and promise rejections (#548).** The standard error type and stack
locations in the game's own chunks only; the message is replaced with a fixed text. Deduped per
minute, at most 10 a minute.

**Handled game failures (#1663).** A `$exception` with `mechanism.handled: true`, type
`GameFailure`, value and fingerprint `<operation>_<code>`, and no stack:

| Operation | Codes | When |
|---|---|---|
| `save_write` | `quota`, `unavailable`, `unknown` | a save (including a new career's first save) did not land: storage full (`QuotaExceededError`, legacy code 22/1014), storage missing or blocked (`SecurityError`, no storage), anything else |
| `save_load` | `unreadable`, `corrupt`, `unsupported` | a save is there but cannot be used: storage threw while reading, the save is damaged or invalid, or it is from a later version |
| `startup` | `failed` | the game's boot failed (the title could not become usable); the error itself still goes as an unhandled report |
| `probe` | `synthetic_probe` | the verification probe below |

Not reported: expected conflicts and refusals (another tab, the slot or card deck changed, a retry
refused, an unconfirmed Classic archive), an empty slot, the player cancelling, and a repaired
save that loaded. The player's messages and the save behaviour are unchanged; the save layer only
names what happened (`noteSaveFailure`).

**Payload allowlist** (rebuilt in `before_send`, anything else dropped): `failure_operation`,
`failure_code`, `app_build`, `platform`, `app_env`, the fixed `$exception_list` entry,
`$exception_level`, `$exception_fingerprint`, and the SDK's anonymous `$lib`, `$lib_version`,
`token`, the cookieless `distinct_id`, `$process_person_profile: false`, `$cookieless_mode: true`.
Never the error message, a stack, save data, club, player or coach names, email, addresses,
replays or anything typed.

**Dedupe and cap.** Each operation and code at most once per page, and at most 5 handled reports
per page in all. A tester whose storage is full sends one `save_write_quota`, not one per autosave.

## Verifying (probe)

Open the build with `?analytics-probe=handled`, for example
`https://nrl-sim-dev.pages.dev/?analytics-probe=handled`, in a normal browser (no Do Not Track or
GPC, Labs off, not automated). Once the title is up and the page idles, it sends one handled report
`probe_synthetic_probe`, tagged with that build's `app_env` and `app_build`. The flag passes no
guard: on a page where analytics is off it does nothing. There is no unhandled probe; to check the
#548 path, throw from the browser console on the title, e.g.
`setTimeout(() => { throw new TypeError('probe') })`; the message arrives replaced.

Then in PostHog, Error Tracking, filter `app_env = dev` and check: the `probe_synthetic_probe`
issue, its `app_build` matching the build in the title's corner, `platform = web`, and no other
properties. Record the build and the date in the PR or issue, never the token.

**Forced save and load failures** are covered offline by `npm run e2e:analytics` (step H): a
corrupt save on the title sends one `save_load_corrupt`, a full store while saving sends one
`save_write_quota` however many saves fail, and the saved bytes are byte-for-byte unchanged.

**Production.** Prod (https://play.straightcooked.com) has no release yet. Repeat the probe on prod
as part of the first release tag's smoke test ([deployment.md](../deployment.md)), filtered to
`app_env = prod`, and record that build there.

## Not covered

- Native crashes and freezes: Android vitals only (eligible devices, Google Play Console). The
  JavaScript reporter cannot see them.
- The Android and iOS WebView: the same JavaScript runs there, but its reporting, native coverage,
  privacy disclosures and store declarations have not been verified. Verify before relying on it
  for a native build.
- Follow-ups after this first slice: a match that cannot finish, and a purchase that succeeded
  while the career stays locked.
- Save writes outside the slot write path (the live-match record, optional counters, What's New)
  fail silently by design and are not reported.
