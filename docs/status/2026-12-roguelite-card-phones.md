# Roguelite card checks on small phones

[Expansion evidence #1304](https://github.com/ch-leon/nrl-sim/issues/1304) · [Catalogue study](2026-12-roguelite-catalogue.md) · [Career and promotion](2026-12-roguelite-career.md) · 13 December 2026

Run the [phone probe](../../scripts/qa-roguelite-card-phones.mjs) from the repository root with Node 22 and Chromium installed.

```sh
export CHROMIUM_PATH=/usr/bin/chromium
node scripts/qa-roguelite-card-phones.mjs
for deck in 0 3 7
do
  QA_PHONE_DECK=$deck node scripts/qa-roguelite-card-phones.mjs
done
```

Append card IDs to narrow the run. Set `QA_PHONE_LAYOUT=320-larger` for the smallest screen at 130% text. The loop pins the earlier catalogues. The script starts Vite on loopback, uses a temporary Chromium profile and writes JSON and local samples under `e2e-output/roguelite-card-phones/`.

## Results

Chromium 154.0.8037.57 tested 320 × 568 at Normal and Larger (130%), 375 × 667 at Normal and 390 × 844 at Larger. Each new ID gets one legal case and one refusal per layout. The table gives the results **per build**.

| Catalogue | New IDs | Layouts | Passing card cases |
| --- | ---: | ---: | ---: |
| 55 | 0 | 4 | Opening and exclusion controls only |
| 70 | 15 | 4 | 120 / 120 |
| 90 | 35 | 4 | 280 / 280 |
| 120 | 65 | 4 | 520 / 520 |

Each build passed all 920 card cases, including 460 successful actions with reloads and 460 refusals. A comparison of the JSON reports found exactly one row per new ID, layout and outcome in each catalogue. The runs recorded clean game sources, no browser exceptions and no HTTP error responses.

| Tested sources | Revision | Cases passed |
| --- | --- | ---: |
| Main Roguelite changes through [#1436](https://github.com/ch-leon/nrl-sim/pull/1436) | `ccdc45ee70a7a7fd822e0a21270067eb91b3c7de` | 920 / 920 |
| Local integration of the same changes and optional experiments through [#1354](https://github.com/ch-leon/nrl-sim/pull/1354) | `a64916d32b146b52fdd6c4b9d748c3be532c77b2` | 920 / 920 |
| Save version 63 with weekly import protection in [#1462](https://github.com/ch-leon/nrl-sim/pull/1462) | `2babfd5bd7940b1b0bcd318b34b07cba949353f2` | 920 / 920 |
| Local integration of version 63 with the corresponding trial changes | `116eafb7a8d168d5e0493782c7befabb03ff9f32` | 920 / 920 |
| Library access and recovery after dismissal in [#1469](https://github.com/ch-leon/nrl-sim/pull/1469) | `9c2f95a9e1a5576740f468de989dd19f66cd0a45` | 920 / 920 |
| Local integration of the dismissal change and optional trials | `f4ef9539cd1dc044b0564083754724cbe19b44c0` | 920 / 920 |

The second, fourth and sixth revisions are local merges. In a scratch checkout, combine the first revision with trial tip `83a1abc0e124ffedcce7f88ab9416f1daa573ff8` for the second. Combine the third or fifth revision with trial tip `3a6dbab3fb02a868c5044c4b74817bc7ee2c8276` for the fourth or sixth. Keep the trial's weekly validator and empty-slot rule where the regular game rejects challenge saves. The browser checks run against Vite. The [career checks](2026-12-roguelite-career.md) also exercise the static release bundle.

A targeted run at `3358a615` caught two misleading refusals. With no fit veteran for One Last Dance or too few players for Super Sub, the disabled action asked the coach to nominate someone. The fix at `75ddd82e` explains the age or bench requirement. Both cases have explicit browser assertions.

## What the check covers

Every layout checks fresh Local and Academy openings, Silver City’s eight fixed cards and its different derby cover (Reg Tie-Up at prop or Clancy Tacklebox at halfback). Regular Card Week still shows five original faces. Regular and pinned careers cannot request the additions.

The browser loads the game’s fonts, CSS, opening, picker, review and save modules. It imports targeted five-card Match picks and seeded three-card Decree picks, taps the actual controls and reopens the saved career. Most cases use Australian Local. Preparations use Academy. Layout checks cover horizontal overflow, clipped card content and 44 CSS pixel touch targets.

- Player signings must match the quoted fee, wage, cash and cap. Coaches must show wages, the waived fee and plays. Blockers include missing funds, an occupied post and the Razzle supporter requirement.
- Trait levels, nominees, quoted sponsor payouts and fixture counts must persist. Both drill partners must receive exactly the shown changes, including mentor fatigue.
- Preparations must preserve the fixture preview’s player list without crediting a play before kickoff. Expense receipts must match the discount, cash due and grant status. Junior Scholarship keeps the full wage on the cap.

Blocked selections must explain the refusal, disable the relevant action and leave the career unchanged. These fixtures check presentation, input and persistence. Draw rates, match outcomes, WebKit and human playtests require separate evidence.
