# UI: Cards (both games)

One card design for everything a coach can sign, build, hire, buy, choose or be
dealt, in both games: the management sim (a League career with the club loop)
and Card Week. It replaces today's mix of rows, tiles and card-week faces with
one shared set of parts.

Approved by Leon on 6 Dec 2026.

- **Mockups:** `docs/design/cards/*.html`. Open `docs/design/cards/index.html`
  to see them all. They are an export of the Claude design canvas
  "Big Coach — Cards" (Leon has the link), drawn at 844×390 (landscape phone).
  Colours, sizes, radii and fixed UI copy in them are the spec. **All data in
  them is placeholder**: names, money, stats and counts come from game state.
- **Builds on:** `docs/specs/ui-supercooked.md` (tokens, rules, shared parts)
  and `docs/specs/star-bands.md` (player tiers).
- **Card Week rules** stay as `docs/specs/846-card-week.md` and
  `docs/specs/card-week-specs-draft.md` describe them. Leon is reworking how
  Card Week plays, so this spec changes how it looks, not what it does.
- **Two games (#1067):** the card parts are engine UI. Put them where both
  games can import them (`src/ui/cards/`, or beside `src/ui/parts.ts`), never
  under card-week code.
- **Issues:** filed on GitHub under the epic [#1115](https://github.com/ch-leon/nrl-sim/issues/1115);
  `docs/specs/ui-cards-issues.md` keeps the same text, in build order.

## Before you start: the code wins on what, the design wins on how

The mockups were drawn from the code on 6 Dec 2026 (main `fdaac584`). Never
break, remove or fake functionality to make a screen match a mockup.

- **The mockup shows something the game doesn't have:** leave it out, or list
  it in §9 Later. Don't stub it.
- **The game has something the mockup doesn't show:** keep it, working, and
  place it with the nearest pattern here. A feature that exists is never
  dropped for space.
- **The mockup and the code disagree on a rule, number, label or order:** the
  code wins. Restyle it; don't change it.
- **Copy from state stays from state.** Only fixed UI copy comes from the
  mockups, and only where it still describes what the code does.
- **Tests guard behaviour.** If a change makes a behaviour test fail, the
  change is wrong. Only layout and markup assertions may be updated, each named
  in the PR.
- **Report every deviation** in a "Didn't match the spec" section of the PR.

## 1. Decisions (6 Dec 2026)

| # | Decision |
| --- | --- |
| C1 | One card face for both games. Same parts, same sizes, same states. |
| C2 | The management sim is a **shop**: its screens show their items as cards. No picks, no hand, no weekly fatigue, no library. Tap a card to select it; its one action sits in the bottom bar. |
| C3 | **Player card tiers follow the star bands:** Common up to 2½★ (overall below 50), Rare 3 to 4★ (50–71), Gold 4½ and 5★ (72 and up). A 5★ player (82+) is Gold with the full holo. No new word: "Gold" and his stars say it. |
| C4 | Only player cards use the bands. Card Week's other cards keep their tier. The management sim's other cards have no tier: a plain frame. |
| C5 | Card Week draws are unchanged. A Gold draw's man (+18 on your best) can land in the Rare band; the frame shows the band and the fee stays what the code charges today, printed on the card. |
| C6 | The canvas palette (§2) replaces the family and tier colours #868 shipped. |
| C7 | A player card's title is the player's name. The card's own name ("Centre off the market") becomes its accessible label and its History line. |
| C8 | Recruit keeps **List** as the default view, with today's DOM, so tests and the tutorial keep working. **Cards** is a switch, remembered per screen. Build opens in **Cards** instead (Leon, 7 Dec 2026), with List one tap away and an explicit List pick remembered. |
| C9 | Card Week's Cards screen retires. The hand moves to a tray above the dock; Opening cards, Active, Strikes and History move to the In play sheet; the HUD "Card week" chip becomes the tray's pick stack. |
| C10 | Anything that needs a new game rule waits (§9). |

## 2. Tokens

Colours, type, radii and spacing are SuperCOOKED's (`src/ui/tokens.ts`). New:

| Family | Colour | Types (the word on the band) |
| --- | --- | --- |
| Squad | `#4aa3ff` | Player, Trait, Gear |
| Club | `#a98bff` | Staff, Attack coach, Set play (Width/Direct/Kicking/Razzle play), Facility, Sponsor, Mission, Outreach day |
| Matchday | `#b8e64a` | Training, Drill, Fatigue relief, Injury repair, Booster |
| Special | `#ff5ca8` | Cash, Specialty, Decree, Choice |

- Band text is ink `#05070d` on the family colour. A bad trait's band is alert `#ff3b1f`.
- Tier frames (2px): Common flat `#2c3a5c`; Rare gradient `#f4f8ff → #a9c4ea → #5a77a3`; Gold gradient `#fff1b8 → #f2c14e → #a8731c`; 5★ conic holo (`#fff1b8, #ffc2e2, #bfe6ff, #d4ffc2`).
- Foil: a light sweep across Rare and Gold faces, 3.6 s; 2.4 s on a 5★. Off under reduced motion.
- Currency icons: the 8×10 pixel art in `src/ui/clubLoop.ts`, unchanged.
- The canvas stylesheet is `docs/design/cards/cards.css` (`.bc-card`, `.bc-mini`, `.bc-back`, `.bc-cur`, `.bc-pc`, `.bc-tray`). Read the values from it; don't ship it as is.

## 3. The card

| Part | Size and type | Notes |
| --- | --- | --- |
| Card | 148×208, radius 12, 2px frame | Pick, catalogue, dialogs. Scale down (0.8–0.9) in sheets; never below 0.6. |
| Mini card | 62×86, radius 9 | Hand tray, library grids, opening pack list. Title 9.5px, two lines. |
| Card back | 148×208 or 62×86 | Ink stripes, orange inner line, BIG / COACH wordmark. |
| Band | 22px, Oswald 600 11px caps | Family glyph + type word. Optional right-hand word: "Default", "Headline trait". |
| Ribbon | 17px, optional | Source: "From your Welfare Manager", "From {club}". |
| Art | 54px | Portrait (generated) or one stroke icon in the family colour. Position code top-left (Archivo 19). Level pips top-right: filled = level, a pulsing outline = the level a duplicate adds. Tier word bottom-right, or the item's own tag in the management sim ("2×2", "One only", "Away 1 wk", "Paddock"). One chip bottom-left ("Coach's pick", "New", "Academy", "Upgrade → II"). |
| Picture | 78px; 64px on landscape phones (Build 70 up to 400px high and 52 up to 350px, Drills 52) | Build, Drills, Sponsors and Supporters use finished art instead of the icon (`CardView.picture`, #1722). Nothing sits over it: the tag, pips and chip go in an ink row underneath, and a drill's building goes on the band. Up to 400px high, Build puts the pips on the band and drops "One only", so at Normal text a whole card fits while the "Add to Home Screen" notice lifts the sheet and the tutorial rings it. Locked: grey. Can't afford or not now: a little duller. Built: full colour. |
| Title | Oswald 700 14px caps | Two lines at most. |
| Facts | JetBrains Mono 10px | Stars + rating + age; wage a season; IQ pill; wearer. |
| Effect | Inter 11px | 12 words at most. The flat number always, the % where there is one. |
| Hint | Inter 10px, muted | "Good if …", the When line, an unlock. |
| Foot | promise word + price badge | Promise word in the family colour, Oswald 9.5px caps. |

**Club pictures (22 Dec 2026, [#1722](https://github.com/ch-leon/nrl-sim/issues/1722)).**
Build cards use the grounds' own building art: level 1 until it is built, then the
level the club has. Drill cards show a still from the drill's scene with players from
the squad in the club's kit. Sponsors and outreach days have their own lots in
`src/art/cards/`, drawn with the grounds' parts. `src/ui/cards/picture.ts` paints each
picture once, after its screen has opened, pausing between pictures so taps still land,
then copies it to later cards. It repaints when the level, kit or players change. Card Week's own cards, Kit bag,
Missions and the other cards keep their icons.

**Player card update (11 Dec 2026, requested by Leon).** Squad and Recruit share
the same card and portrait sizes, scaled to 78% on landscape phones. On short
screens the Squad header scrolls with the cards. The facts spell out the rating
as `Overall 40`, and the position badge uses `5/8` for five-eighth.

**Portrait comparison ([#1413](https://github.com/ch-leon/nrl-sim/issues/1413), 16 December 2026).**
The game draws an 80 × 80 bust in an 84 × 91
frame. This preserves the original 48 × 52 aspect ratio in player details.
Use the same drawing at 28 × 32 in Squad and in the existing card slots.
The profile key or legacy ID sets the face and mouth. Natural position sets
build when available. The screen still chooses the club or training shirt
and whether to reveal the player. Keep names visible in play. Only the
comparison screenshots hide names. Developer builds can compare the old portraits with
`?portraitTrial=game`. Release builds always use the new portraits.

**Player identity ([#1414](https://github.com/ch-leon/nrl-sim/issues/1414)).**
Recruit and Card Week offers use the training shirt. After signing, Squad,
Contracts, Lineup, the Card Week target picker, week-start level cards and
the full-time award use the club shirt. After a transfer, the rival squad and
details use the buyer’s colours. A rival club edit refreshes both the name
and the strip. The kit designer passes the selected player's natural position
to its card preview. Scripted challenge opponents without positions keep their
ID-based build. The full-time award uses initials for rivals, missing players
and ambiguous names. Uncollected and locked cards never show the portrait.

**Kit previews ([#1415](https://github.com/ch-leon/nrl-sim/issues/1415)).**
New Club models the default strip on the
opening captain. Kit & colours uses the highest-rated numbered player on
the current team sheet. Show both strips front and back, with one shared
Front/Back control on small screens. The card wears the draft home kit
and shares the same player profile as both kit previews.
Keep drafts out of the club registry. The fixture can select an alternate
or a temporary clash strip without changing the saved design.

Keep the captain, kicker and unspent points together in the Lineup card body.
On narrow cards with a portrait and role or points badges, put worn gear
above the portrait to leave room for the surname. Preserve the buttons,
accessible labels and existing compact Card Week layouts. On the 53 × 73
week-start mini card, keep the colour stripe, centre the surname and stamp
the level just below the card so the text stays clear during the animation.

**Player identity ([#1414](https://github.com/ch-leon/nrl-sim/issues/1414)).**
Recruit and Card Week offers use the training shirt. After signing, Squad,
Contracts, Lineup, the Card Week target picker, week-start level cards and
the full-time award use the club shirt. After a transfer, the rival squad and
details use the buyer’s colours. A rival club edit refreshes both the name
and the strip. The kit designer passes the selected player's natural position
to its card preview. Scripted challenge opponents without positions keep their
ID-based build. The full-time award uses initials for rivals, missing players
and ambiguous names. Uncollected and locked cards never show the portrait.

**Kit previews ([#1415](https://github.com/ch-leon/nrl-sim/issues/1415)).**
In the developer match trial, New Club models the default strip on the
opening captain. Kit & colours uses the highest-rated numbered player on
the current team sheet. Show both strips front and back, with one shared
Front/Back control on small screens. The card wears the draft home kit
and follows the independent portrait option. Use
`?artTrial=88&portraitTrial=chibi` to compare all three together.
Keep drafts out of the club registry. The fixture can select an alternate
or a temporary clash strip without changing the saved design.

Keep the captain, kicker and unspent points together in the Lineup card body.
On narrow cards with a portrait and role or points badges, put worn gear
above the portrait to leave room for the surname. Preserve the buttons,
accessible labels and existing compact Card Week layouts. On the 53 × 73
week-start mini card, keep the colour stripe, centre the surname and stamp
the level just below the card so the text stays clear during the animation.

**Promise words** say what the action does: Sign, Build, Hire, Buy, Book day,
Joins now, Hires now, Unlocks build, Deal, Next match, Rest of season, Any week,
On one player, Playbook; and the owned states Hired, Built, Signed, Taken · n,
Worn, In the kit bag.

**Accessible name:** "{type}, {tier}, {title}, {price}". The card's action
lives in the bottom bar, so the face itself is a single selectable button.

## 4. Price badge

- **Cash:** short on the card ("$24.5k"), full in the bar ("$24,500").
- **Free:** outline "Free".
- **Pays you:** green tint, "Pays $20k", "+$40k".
- **Club-loop currencies:** pixel icon + number on the card; the full label
  ("8 Electrolytes") in the accessible name and the bar. Mixed prices sit side
  by side. A perk's discount strikes the usual number through (`currencyAmount`
  `was`), as the code does today.
- **Short:** amber tint, "Need $3.7k".
- **Rates:** "$800/wk", "$14k once".
- **No price:** gear and locked items show their source or unlock line instead.

## 5. States

| State | Look |
| --- | --- |
| Selected | Lifts 10px, 2px white ring. |
| Refused | Content at 45%; the code's own reason in an amber box at the foot. |
| Kept (in a pick) | Dimmed with a KEPT stamp. |
| Duplicate | "Upgrade → II" chip; the next pip pulses; promise "No hand slot". |
| From staff | Ribbon in the family colour. |
| Short of cash | Amber price badge. |
| Locked (gear, library) | Outline icon, content at 45%, a neutral source box. |
| Not collected yet | Ink tile, "?", the type word. |
| New | Accent-outline chip. |

SuperCOOKED's rules hold: one orange button per screen (on card screens it is
the bar's action), and disabled stays visible and says why.

## 6. The management sim

| Screen | Mockup | What changes | Keep |
| --- | --- | --- | --- |
| Recruit | `11-recruit` | Cards open first and remember the coach’s List preference. Each free agent has a player card with Coach’s Pick in the header, Found by, New and Academy with the facts, the trait or "Grows to", the fee after the Scout Office, the code's refusals (SQUAD FULL, OVER CAP, NEED $X). Bar: name, fee, cap; Player page; Sign. | Groups All / Halves / Hooker / Forwards / Backs, Shortlist switch, Sort, Send the scouts, the summary line, the reach line, one-tap Sign with Undo, every `data-*` hook and tutorial anchor. |
| Build | `12-build` | A Cards / List switch. Facility card: level pips, footprint tag, what it makes (currency icon), the drills it opens. Locked: the unlock reason. One-only and built: "Built · L1 · tap it on the grounds", price "—". Bar: Place it, straight into today's placement bar. | Upgrade, Move and Demolish stay on the grounds; the struck price under Bolts & All; "See coach calls ▸". The tutorial's first step must follow the select step. |
| Staff & board | `13-staff` | Staff cards: hired (name · appointed, wage a week, Release in the bar) or not (fee once, wage a week, Hire). Attack coaches as a row, one at a time, locked reasons as today. | The Board tab, objectives and chips, patience. Names roll on hire, as today. |
| Playbook | `14-playbook` | Play cards by family (Width / Direct / Kicking / Razzle play), style tag, IQ pill, When line, "Taken · n". Bar: Take into the match or Buy, with the full Needs line. Locked: "Hire the {coach} to buy". | Three taken at most; the coach card and the no-coach state; Other coaches' plays. |
| Decision | `15-decision` | Each choice is a card (Special, "Choice"), the default marked on the band, Sure / risk pills, the money as the price badge. Tap answers, as today. | "N weeks to answer, or it's …", the ask before Advance, Later. Two choices per card, as the events have. |
| Player · Traits | `16-traits` | Trait cards: pips, "Headline trait" on the band, bad traits on a red band. Empty: "None — a solid citizen". | Stats, Deal and Record tabs. |
| Sponsors | `18-sponsors` | Sponsor cards: business tag, pay at the club's league, perk and gear, sit-down pips and the Snags price, or Signed and paid this season, or the unlock line. Bar: the sit-down summary, the gag and Sit down. | The left column, Manage sign and Take sign down, the Long Lunch, no board, board full, signed without a space, all eight sponsors. |
| Drills | `19-drills` | Drill cards (Matchday, "Drill"): stat +0.5, the building, the price (mixed and struck as the code has them). The players picked sit under the cards with before → after. | One to three players, the blocks and dialogs. |
| Kit bag | `20-kit-bag` | Gear cards: worn by, wearing in, in the kit bag, or locked with the source line. Bar: Give to a player. | The player rows, Take off, the confirm. |
| Missions | `21-missions` | Mission cards: who, away, price, what it brings back, the offer line. Bar: Send someone. | Away now, the empty states, Call home. |
| Supporters | `22-outreach` | Outreach-day cards: price, supporters (struck under Buzzer FM), the block reason. Bar: Book day. | The one-in-three-weeks rule and the rest weeks. |
| Full time | `17-last-match` | The full-time card's pills (result, gate, ladder, injuries) on the same page as the report. | The report, as today. The per-player table is Later (§9). |

Not cards: supporter milestones, the paywall, History, board objectives,
Finance, Contracts.

## 7. Card Week

| Screen | Mockup | What changes |
| --- | --- | --- |
| Card faces | `00`, `01`, `02` | The shared parts, the new palette, player tiers by band, the player's name as the title. |
| Pick | `31-cw-pick`, `32-cw-decree-pick` | Full screen, not a pop-up. Select a card; the bar holds Take (or Upgrade, or Adopt) and Play now. The header keeps the count lines, Reroll ($X) and Pass. Picks waiting show as chips, the newest tagged Latest. Pass confirms, the hand-full Discard step and every refusal keep the code's words. |
| Club and hand | `33-cw-club-hand` | A tray just above the dock: the pick stack (a count badge and a glow while a pick waits, "Next pick after R9" when idle), a fan of five mini cards with empty slots and "Hand 4/5 · recovery 2/2", and the In play stack (Decree, deal, boosters). The HUD chip goes. |
| Hand open | `34-cw-hand-open` | Tap the fan: the selected card large, who it suits, Discard and the next step. |
| Choose a player | `35-cw-target` | The Squad pitch in targeting mode: valid players ringed in the card's family colour, others dimmed, a before → after tag, and a placement-style bar (Cancel, Play on {name}). For traits, training, boosters, Fatigue wipe and Injury repair. Ice baths has no target, as today. |
| Player card | `36-cw-sign-player` | Fee, cash after, wage on the cap bar, contract, where he goes (`placeSigning`), "Replaces {name}" with the release payout. |
| After full time | `30-cw-impact` | When a pick is waiting, full time leads here first: the last match's Tries / Breaks / Tackles and fatigue now (moved out of the pick), the cards in play, the strike line. Primary: Pick cards. |
| Cup tie lineup | `37-cw-cup-tie-lineup` | The lineup before an Open Cup tie with each player's fatigue cost from `fatiguePreview`. It edits the one lineup. |
| In play sheet | `41-cw-in-play` | Opens from the tray: Opening cards (Play / Move to hand / Discard), Active (as `screens/cards.ts` lists it today), Strikes, Staff cards, History. |
| Blueprints | `40-cw-blueprints` | Build tiles keep "Needs its blueprint card". |
| Opening | `50`, `51`, `52`, `53` | The pack turns one card at a time (Reveal all, Skip); the pack list with prices; library picks n of 3 with Bring card / Remove pick and Confirm opening cards; the empty-library line. A Library screen in Office is Later. |
| Week summary | — | Unchanged. "New card pick" opens the full-screen pick. |

## 8. Motion

Mockups `60`–`65` loop each moment. All motion turns into a cross-fade under
`prefers-reduced-motion`.

| Moment | Timing |
| --- | --- |
| Deal and reveal | Cards slide in from the deck 120 ms apart (320 ms ease-out) and flip 260 ms each. Gold waits 400 ms, then flips with a 180 ms white flash, rays and one foil sweep. Tapping, scrolling or tabbing to a card turns all cards face up immediately. |
| Take into the hand | The card lifts 10 px (120 ms), arcs and shrinks into its slot (420 ms, `cubic-bezier(.2,.8,.2,1)`); the slot rings once (300 ms). |
| Play onto a player | Valid players ring, the card shrinks into the player (380 ms), a ring bursts (400 ms) and the effect tag rises (500 ms). Lineup keeps the booster text clear of the fitness and role badges and names the fixture once in the visible text and the accessible label. |
| Duplicate levels up | The copy slides onto its twin (300 ms), a 120 ms flash, the next pip fills and "LEVEL II" stamps in (200 ms, overshoot). |
| Fatigue | At week start, bars drop 20 (500 ms). Ice baths sends a wash across the squad from left to right (700 ms, 100 ms per lane). Both summaries show up to three players per lane, starting with the most tired, and count the other players who recovered. Long names wrap. |
| Staff card | The staff tag slides in (250 ms), one card drops out (200 ms) and the staff card takes its place (350 ms). |

## 9. Later: needs new game rules

Not in this rollout. Mockups `04-later`, `17-last-match` (table) and
`38-cw-kickoff-check-later` show them.

- A per-player last-match table in management-sim careers (only Card Week stores the tallies).
- "Cards that fired" and each player's fatigue change after a match.
- A kick-off check when a starter is over 60.
- A separate Cup side that leaves the League lineup alone.
- A Library screen in Office.
- A week-summary line when a player's frame changes band.
- Founding cards that apply the moment they're opened.
- Three-choice decisions and rival bids.
- Gear in Card Week (#945, on hold) and the in-match booster (#851).

## 10. Build order

The issues are in `docs/specs/ui-cards-issues.md`: [#1099](https://github.com/ch-leon/nrl-sim/issues/1099) (shared parts)
first, then the management-sim screens ([#1100](https://github.com/ch-leon/nrl-sim/issues/1100) to [#1106](https://github.com/ch-leon/nrl-sim/issues/1106)) and the Card Week
screens ([#1107](https://github.com/ch-leon/nrl-sim/issues/1107) to [#1113](https://github.com/ch-leon/nrl-sim/issues/1113)) in any order that respects each issue's
"Depends on" line. One PR per issue. Before each, check open PRs that touch the
same files (`recruit.ts`, `build.ts`, `cardWeek.ts`, `lineup.ts`, `dom.ts`).
