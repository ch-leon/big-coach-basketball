# Cards UI: issues

Approved by Leon on 6 Dec 2026. Spec: `docs/specs/ui-cards.md`. Mockups:
`docs/design/cards/`. Filed on GitHub on 6 Dec 2026 under the epic
[#1115](https://github.com/ch-leon/nrl-sim/issues/1115), one issue per section, in build order (label `enhancement`;
the parked ideas `documentation` and `backlog`). The GitHub issues are the live
copies; each heading keeps its original work item ID (CARDS-n) for reference.

Every issue starts with these lines:

> Part of the cards UI rollout, approved by Leon on 6 Dec 2026. Spec:
> [docs/specs/ui-cards.md](../specs/ui-cards.md). The code wins on what, the
> design wins on how (spec, "Before you start"). Every agent prompt starts:
> read AGENTS.md, CLAUDE.md and docs/hub first, and check open PRs that touch
> the same files.

And every "Done when" ends with these lines:

> - Works at 667×375 and with Large and Larger text; the webkit shard is green.
> - No behaviour test changes; any layout assertion changed is named in the PR.
> - The PR ends with "Didn't match the spec".
> - `npx tsc --noEmit`, `npx vitest run` and `npm run build` pass.

---

## #1099 · Cards: shared card parts for both games (face, mini, back, price badge, tiers) (CARDS-1)

**Spec** §2–§5. **Mockups** `00-card-anatomy`, `01-card-set`, `02-player-tiers`.

### What it does

One set of card parts both games use (#1067: engine UI, not card-week code).
Put them in `src/ui/cards/` (or beside `src/ui/parts.ts`) as pure view
builders plus their CSS.

- Card face 148×208: band, optional ribbon, art (portrait or icon, position
  code, level pips, tier word or tag, one chip), title, facts, effect, hint,
  foot (promise word + price badge).
- Mini card 62×86 and the card back.
- Family colours from spec §2, replacing the ones #868 shipped. The type word
  is always on the band.
- Tier frames Common, Rare, Gold with the foil sweep; the 5★ holo.
- `playerCardTier(overall)` beside `starsForOverall`: Common below 50, Rare
  50–71, Gold 72+, a five-star flag at 82+.
- Price badge: cash, Free, Pays, short, per week, once, and the club-loop
  currencies with the existing pixel icons (mixed prices, struck usual price).
- States from spec §5. Accessible name "{type}, {tier}, {title}, {price}".
- Reduced motion: no foil, no pulses.

### Not in this issue

Using the parts on any screen. Any rule change.

### Done when

- The builders render every card kind in `src/data/cards.ts` and every item
  the later issues need (facility, staff, play, choice, trait, sponsor, drill,
  gear, mission, outreach day) from plain view data, with unit tests.
- `playerCardTier` is tested on 49/50, 71/72 and 81/82 and matches `STAR_BANDS`.
- A test fails if a card kind has no family and type.
- Band text and all card text meet 4.5:1.

**Depends on** nothing. Build first.

---

## #1100 · Recruit: a Cards view of the free agents (CARDS-2)

**Spec** §6 Recruit. **Mockup** `11-recruit`.

### What it does

- A Cards / List switch in the Recruit header, remembered. **List stays the
  default and keeps today's DOM exactly** (`[data-row-player]`,
  `.nrl-row-action`, `[data-recruit-group]`, `[data-sort-menu]`,
  `[data-recruit-pool-switch]`, `[data-recruit-view]`, `[data-coach-pick]`, the
  tutorial anchor).
- Cards view: a player card per free agent with the tier from
  `playerCardTier`, the chips (Coach's pick, Found by {name}, New, Academy), his
  headline trait or "Grows to ★★★★" (same rule as today), fee after the Scout
  Office discount, wage a season, and the code's refusals (SQUAD FULL, OVER
  CAP, NEED $X).
- Tap selects; the bar shows name, position, fee and cap, with Player page and
  Sign · $X.

### Keep

Groups (All, Halves, Hooker, Forwards, Backs), Shortlist, Sort, Send the
scouts, the summary line, the reach line, Undo.

### Done when

- Signing from the Cards view does exactly what the row's Sign does, Undo
  included.
- Every existing recruit test and the tutorial pass untouched.

**Depends on** [#1099](https://github.com/ch-leon/nrl-sim/issues/1099).

---

## #1101 · Build: a Cards view of the facilities (CARDS-3)

**Spec** §6 Build. **Mockup** `12-build`.

### What it does

- A Cards / List switch; List stays the default and unchanged.
- Facility card: level pips, footprint tag, what it makes per week with the
  currency icon, the drills it opens; locked shows the unlock reason; a built
  one-only shows "Built · L1 · tap it on the grounds" and price "—".
- Tap selects; the bar shows "{Name} · {footprint} · one-off cost" and
  Place it, which opens today's placement bar ("Build here · $X").

### Keep

Upgrade, Move and Demolish on the grounds only. The struck price under the
hardware sponsor. "See coach calls ▸". Card Week's "Needs its blueprint card".

### Done when

- Placing from the Cards view charges and places exactly as the tile does.
- The tutorial still runs end to end: its first step anchors a buildable card
  and waits for the select before the placement bar.

**Depends on** [#1099](https://github.com/ch-leon/nrl-sim/issues/1099).

---

## #1102 · Staff and Playbook as cards (CARDS-4)

**Spec** §6. **Mockups** `13-staff`, `14-playbook`.

### What it does

- Staff & board, Staff tab: a card per role. Hired: "{Name} · appointed", wage
  a week, Release in the bar. Not hired: fee once, wage a week, Hire in the
  bar, no name (it rolls on hire, as today). Attack coaches as a row with
  "one at a time" and today's locked reasons.
- Playbook: a card per play, band "{Family} play", style tag, IQ pill (✓ IQ or
  ⚠ name n/n), the When line, "Taken · n". The bar holds Take into the match or
  Buy · $X with the full Needs line. Plays you can't buy say "Hire the {coach}
  to buy".

### Keep

The Board tab, objectives, patience; Release's two taps; three plays taken at
most; the coach card, the no-coach state, Other coaches' plays.

### Done when

- Hiring, releasing, buying and taking plays behave exactly as today.

**Depends on** [#1099](https://github.com/ch-leon/nrl-sim/issues/1099).

---

## #1103 · Decisions and player traits as cards (CARDS-5)

**Spec** §6. **Mockups** `15-decision`, `16-traits`.

### What it does

- Decision popup: each choice a card (Special, "Choice"), "Default" on the
  default's band, Sure and risk pills, the money from `describeChoice` as the
  price badge. Tapping a card answers it, as tapping the choice does today.
- Player page, Traits tab: a trait card per trait with pips, "Headline trait"
  on the band, bad traits on an alert-red band, "On the pitch" as the hint.
  Empty: "None — a solid citizen".

### Keep

"Decision · n of N", the deadline line, Later, the ask before Advance, the
Welfare Manager's halved risk.

**Depends on** [#1099](https://github.com/ch-leon/nrl-sim/issues/1099).

---

## #1104 · Sponsors as cards (CARDS-6)

**Spec** §6 Sponsors. **Mockup** `18-sponsors`.

### What it does

A sponsor card per sponsor (Club, "Sponsor"): the business tag, pay at the
club's league (`sponsorPayText`), the perk and the gear line, then one of:
sit-down pips and the Snags price; Signed with paid this season and
"Manage sign ▸"; or the unlock line in amber. The gag moves to the bar with the
sit-down summary and Sit down.

### Keep

All eight sponsors (the list scrolls), the left column, Take sign down and its
confirm, the Long Lunch invitation and note, no board, board full, signed
without a space, the sit-down confirm and result dialogs.

**Depends on** [#1099](https://github.com/ch-leon/nrl-sim/issues/1099).

---

## #1105 · Drills and the kit bag as cards (CARDS-7)

**Spec** §6. **Mockups** `19-drills`, `20-kit-bag`.

### What it does

- Drills: a card per drill (Matchday, "Drill"): stat +0.5 or a week off an
  injury, the building as the tag, the price with currency icons (mixed, and
  struck under a sponsor perk), locked "Needs a {Building}". Under the cards,
  the players picked with "62.3 → 62.8 +0.5" or their block. Bar: Run drill.
- Kit bag: a card per item (Squad, "Gear"): the effect; worn by {name},
  "Still wearing in", "In the kit bag", or locked with its source line.
  Bar: Give to a player.

### Keep

One to three players, every block, the run and done dialogs; the player rows,
Take off and the confirm.

**Depends on** [#1099](https://github.com/ch-leon/nrl-sim/issues/1099).

---

## #1106 · Missions and outreach days as cards (CARDS-8)

**Spec** §6. **Mockups** `21-missions`, `22-outreach`.

### What it does

- Missions: a card per offer (Club, "Mission"): away n weeks, who, the price,
  what it brings back, the offer line ("Week 9 · 3 weeks left", "This week ·
  last chance"), needs or in place. Bar: Send someone.
- Supporters: a card per outreach day (Club, "Outreach day"): price in Snags,
  supporters (struck under Buzzer FM), the block reason. Bar: Book day.

### Keep

Away now, the empty states, Call home; one outreach day every three weeks and
the rest weeks.

**Depends on** [#1099](https://github.com/ch-leon/nrl-sim/issues/1099).

---

## #1107 · Card Week: faces use the shared parts (CARDS-9)

**Spec** §7 Card faces, decisions C3–C7. **Mockups** `01-card-set`, `00-card-anatomy`.

### What it does

The pick, the hand and the active cards draw with the [#1099](https://github.com/ch-leon/nrl-sim/issues/1099) parts: the new
palette, player tiers by star band, the player's name as the title (the card's
name, "Centre off the market", becomes the accessible label and the History
line).

### Not in this issue

Any rule. Draw generation and fees stay as the code has them (C5).

### Done when

- No "Grey", no old family colours anywhere the player can read.
- Saves load unchanged.

**Depends on** [#1099](https://github.com/ch-leon/nrl-sim/issues/1099).

---

## #1108 · Card Week: a full-screen pick (CARDS-10)

**Spec** §7 Pick. **Mockups** `31-cw-pick`, `32-cw-decree-pick`.

### What it does

The pick opens full screen, not as a pop-up. Tap a card to select it; the bar
holds Take (or Upgrade, or Adopt) and Play now. The header keeps the heading,
the count lines, Reroll ($X) and Pass. Picks waiting are chips (Latest on the
newest). Starter and Decree picks use the same screen.

### Keep

Every count line, refusal, pass confirm, the hand-full Discard step, the
expiry toast, the target step (until [#1110](https://github.com/ch-leon/nrl-sim/issues/1110) moves it to the pitch), and when
the pick opens by itself.

**Depends on** [#1107](https://github.com/ch-leon/nrl-sim/issues/1107).

---

## #1109 · Card Week: hand tray above the dock and the In play sheet (CARDS-11)

**Spec** §7 Club and hand, In play sheet, decision C9. **Mockups**
`33-cw-club-hand`, `34-cw-hand-open`, `41-cw-in-play`.

### What it does

- A tray just above the dock on Club and Squad: the pick stack (count badge,
  glow while a pick waits, "Next pick after R9" idle; opens the pick), the hand
  as a fan of five mini cards with empty slots and "Hand n/5 · recovery n/2",
  and the In play stack (Decree, deal, boosters).
- Tap the fan: the hand opens with the selected card large, Discard and Play.
- The In play sheet replaces the Cards screen: Opening cards (Play, Move to
  hand, Discard), Active (as `screens/cards.ts` lists it), Strikes, Staff
  cards, History.
- The HUD "Card week" chip goes.

### Done when

- Everything the Cards screen showed is reachable from the tray or the sheet.
- Management-sim careers show no tray.

**Depends on** [#1108](https://github.com/ch-leon/nrl-sim/issues/1108).

---

## #1110 · Card Week: play cards onto players on the Squad pitch (CARDS-12)

**Spec** §7 Choose a player, Player card, Cup tie lineup. **Mockups**
`35-cw-target`, `36-cw-sign-player`, `37-cw-cup-tie-lineup`.

### What it does

- Playing a trait, training, booster, Fatigue wipe or Injury repair card opens
  the Squad pitch in targeting mode: valid players ringed in the card's family
  colour, others dimmed with the code's reason, a before → after tag on the
  picked player, and a placement-style bar (Cancel, Play on {name}). Ice baths
  has no target.
- Playing a player card opens a confirm: fee, cash after, wage on the cap bar,
  contract, where he goes (`placeSigning`), "Replaces {name}" with the release
  payout.
- The lineup before an Open Cup tie shows each player's fatigue cost
  (`fatiguePreview`). It edits the one lineup.

### Keep

Every target refusal and row label the picker has today.

**Depends on** [#1109](https://github.com/ch-leon/nrl-sim/issues/1109).

---

## #1111 · Card Week: the last match after full time (CARDS-13)

**Spec** §7 After full time. **Mockup** `30-cw-impact`.

### What it does

When a pick is waiting, Back to club becomes Pick cards and full time leads to
this screen first: the last match's Tries, Breaks and Tackles per starter (the
panel that sits under the pick today) with fatigue now, the cards in play, the
strike line. Primary: Pick cards ▸; Later goes to the club.

### Not in this issue

"Cards that fired" and per-player fatigue change (Later, spec §9).

**Depends on** [#1108](https://github.com/ch-leon/nrl-sim/issues/1108).

---

## #1112 · Card Week: opening pack reveal and library picks (CARDS-14)

**Spec** §7 Opening. **Mockups** `50-cw-opening-reveal`, `51-cw-opening-pack`,
`52-cw-library-picks`.

### What it does

The opening turns the pack one card at a time (Reveal all, Skip: the same
cards), then lists the pack with each card's price, then the library picks
(n of 3, Bring card / Remove pick, a cap meter) and Confirm opening cards.

### Keep

The empty-library line, Finn Marlow's refusal, the save error, no close button
until confirmed.

**Depends on** [#1107](https://github.com/ch-leon/nrl-sim/issues/1107).

---

## #1113 · Card Week: motion (CARDS-15)

**Spec** §8. **Mockups** `60`–`65`.

### What it does

The deal and reveal, taking into the hand, playing onto a player, a duplicate
levelling up, fatigue bars at week start and under Ice baths, and a staff card
arriving, at the spec's timings. All of it becomes a cross-fade under
`prefers-reduced-motion`, and a tap skips the reveal.

### Done when

- No animation delays a tap: every action works mid-animation.
- A match still replays identically (motion is UI only).

**Depends on** [#1108](https://github.com/ch-leon/nrl-sim/issues/1108), [#1109](https://github.com/ch-leon/nrl-sim/issues/1109), [#1110](https://github.com/ch-leon/nrl-sim/issues/1110).

---

## #1114 · Later: card ideas that need new rules (parked) (CARDS-16)

Labels `documentation` and `backlog`. Not to be built until each has its own spec.

Spec §9 lists them: the per-player last-match table in management-sim careers;
"Cards that fired" and per-player fatigue change; a kick-off check over 60
fatigue; a separate Cup side; a Library screen in Office; a week-summary line
when a player changes band; founding cards that apply on opening;
three-choice decisions and rival bids; gear in Card Week (#945) and the
in-match booster (#851). Mockups `04-later`, `38-cw-kickoff-check-later`.
