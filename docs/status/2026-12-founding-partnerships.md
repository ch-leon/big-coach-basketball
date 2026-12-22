# Founding partnerships · 12 December 2026

[#1291](https://github.com/ch-leon/nrl-sim/issues/1291) adds a read-only preview to the reveal, priced pack, selected library card and confirmed opening cards. It applies only to versioned Local and Academy Roguelite careers. An inspected library card counts alongside the picked cards while there is still a spare pick. Other options and face-down recruits are excluded. The expandable hint shows a legal order, named targets, releases, cash spent and any setup still needed. The match engine and the existing on-squad hints are unchanged.

## Verification

The pre-expansion run at `70a4b8b25ebc867748da36ebe1d5767936b5b120` reproduced the original counts exactly. Across fresh Normal Local careers with an empty library, seeds 1–500, 24 packs showed an immediate recruit hint. Another 91 could show one on a different recruit after a legal first action. These are opportunities from the existing single-card hint. The comparison does not require a legal second signing. Count two-card hints separately.

- `npx vite-node scripts/qa-opening-pairings.ts` repeats the comparison with the original catalogue. It prints the current SHA.
- `npx vitest run tests/systems/foundingPartnerships.test.ts tests/ui/foundingPartnerships.test.ts tests/ui/rogueliteOpening.test.ts --maxWorkers=1 --minWorkers=1` passed 12 tests. They include applying the proposed actions to copies, a release that only works in reverse order, a full hand, a stale screen and a reload.
- `CHROMIUM_PATH=/path/to/chromium node scripts/qa-founding-previews.mjs` exercised disclosure, Skip, library selection and text wrapping at 320×568, 375×667, 667×375 and 844×390. Normal and Larger text passed in Chromium. The script writes screenshots under `e2e-output/founding-previews/`.

Coach recognition and match outcomes remain open questions for the separate [winger playtest](https://github.com/ch-leon/nrl-sim/issues/1276).
