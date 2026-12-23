# Big Coach components

The guidelines for every part of the Big Coach UI kit, grouped as in the design system. Styles are in `bundle.css`; previews of each are in the Big Coach design system on claude.ai.


## Brand

### Wordmark

The game's name as a mark. **Wordmark A, the type wordmark, is the logo** (chosen by Le, December 2026): Archivo Black, BIG in white, COACH in `accent`, RUGBY LEAGUE in Oswald under it. It is what `src/brand.ts` and the title screen already use.

The pixel wordmark (B) is retired. Its files are no longer among the logos; don't use it anywhere, including social.

#### Use

- Full lockup: app icon left, wordmark right, the sport line under COACH. Title screen, store art, site header, press, the opening frame of a video.
- Stacked wordmark alone: where the icon is already on screen (the store page's header, the loading screen).
- One-line wordmark: horizontal slots under 120px tall.
- Short wordmark (BIG COACH, no sport line): the rotate card, small partner text beside a favicon, and the social corner tag when the sport is clear from the account.
- Smallest sizes: stacked 40px tall, one-line and short 24px tall. Below that, use the app icon alone.

#### Rules

- BIG is `text` (white) on dark grounds and `navy` on `cream`; COACH is always `accent`.
- The sport line is the only part that changes between Big Coach games. Set it in caps, tracked, the full width of COACH.
- Clearspace is the height of the C in COACH on every side. Nothing enters it.
- Never outline, stretch, recolour BIG and COACH to anything else, add a shadow, or set the name in another face.
- Use the outlined SVGs in `logos/` for anything outside the game; in the game and on HTML pages, `.bc-wordmark` sets it live.
- The parent line reads "A STRAIGHT COOKED GAME": STRAIGHT COOKED in `display`, COOKED in `accent`, the rest in `label` caps, `muted`.

### AppIcon

The app icon: a pixel rugby league pitch on an orange plinth, on ink. It is the brand's only picture mark.

#### Use

- The master (`src/art/appIcon.png`, 1254px) for stores, the site and any icon 64px or larger.
- The small cut (`assets/family/big-coach-rugby-icon-small.png`, a 32-pixel grid) for 48px and under: notifications, favicons, settings lists. Proposed.
- Always on `ink`. The icon's own ground is part of it: don't place the slab on another colour or crop to the slab.
- Let the platform round the corners. Never add a border, a gloss, a shadow or the wordmark inside the icon.

#### Colour

The icon's colours are tokens: `pitch-light`, `pitch-dark`, `chalk`, `plinth`, `plinth-shade`, `tunnel`. Proposed: draw the plinth in `accent` and its shaded face in `accent-deep`, so the icon and the UI share one orange.

### FamilyIcons

How every Big Coach game's icon is built: the same pixel slab on an orange plinth, on ink, with only the playing surface and its fixtures changed.

#### The template

- Ground: `ink`. Plinth: `accent` lit face, `accent-deep` shaded face, the `tunnel` doorway under the near end.
- Slab: 2:1 pixel isometric, long axis rising to the right, the near end and the long front face showing.
- Surface: the sport's own colour (`pitch-light`/`pitch-dark`, `surface-soccer`, `surface-basketball`, `surface-hockey`) with its markings in `chalk` (white on blue turf).
- Fixtures: what stands up from the surface names the sport: H posts, goals, hoops, cages. One pair, at the two ends.

#### Rules

- Never change the plinth colour, the angle or the ground per sport. That is what makes the family.
- Every sport keeps a surface hue that parts from rugby's green at thumbnail size: soccer leans yellow, basketball is timber, hockey is blue.
- The wordmark keeps BIG COACH identical; only the sport line under it changes (see `family.md`).

### PixelType

The game's 3×5 pixel font (`src/art/match/font.ts`): capitals, digits and ! - ' only, one pixel between glyphs.

#### Use

- Only inside the pixel world: hoardings, the stadium sign, the big screen, and club names painted on the pitch. Never the logo.
- Draw it on whole pixels at a whole-number scale (2×, 3×, 6×…), nearest-neighbour. Never anti-aliased, never at fractional sizes.
- Never for UI text, buttons or sentences: those are `label`, `body` and `num`.
- Colours: `chalk` on grass and timber, `accent` for a score or a moment, `text` on ink.


## Controls

### Button

Oswald caps on a 10px-radius block, 44px tall at least. One orange primary a screen: the next thing to do.

#### Variants

- `is-primary` (`accent`, `on-accent` text): the one next action. Play Week is the screen's primary; when a sheet opens with its own primary, Play Week turns secondary until it closes.
- Default (`raised`): everything else.
- `is-outline` (1px `outline` edge): a quieter choice beside a primary, e.g. Advance anyway.
- `is-danger` (`neg` text on `raised`): Release, Sack, Delete. Two taps, never orange.
- `is-big`: Play Week in the dock and the title's Continue; may carry a `small` line of context.

#### States

- Disabled stays visible and says why in a `bc-why` line in `neg` ("Need $18k", "Rep 50 needed"). It drops to 45–55% opacity; a primary with a reason takes the `raised` fill so the amber reads.
- Focus: a 2px `accent` ring, 2px out. Hover (pointer only) and press use `raised-hover` / `accent-hover`; press shrinks to 97%, not under reduced motion.

#### Consumer provides

The label (a verb, 1–2 words), an optional reason line, and the click handler. Use `<button>`.

### Segmented

A `panel` track with 8px-radius tabs inside it: switches views on one screen.

- Inside a sheet the selected tab is white with `on-accent` text.
- Orange (`is-main`) only for a screen's main switch, such as Squad / Recruit. At most one orange switch a screen, and never beside an orange button.
- Labels: Oswald caps, 1–2 words. A track too long for its room scrolls and fades at the cut side.
- Consumer provides the options, the selected one (`aria-pressed` or `aria-selected`) and the change handler.

### Switch

An on/off role or setting with its label in Oswald caps beside the track: on is `accent` with an `on-accent` knob.

- Use for a yes/no that applies at once (Goal-kicker, Reduced motion). For a choice of two or more views use Segmented.
- Consumer provides the label, `aria-checked` and the toggle handler. Use `role="switch"` on a `<button>`.


## Status

### StatusPill

A dot and a word on a 12% tint with a 45% edge: fitness, morale, injury.

- Good `pos`, watch `neg`, bad `alert`. Status colour always comes with a word; never a bare coloured dot in a list without one nearby.
- Words are the game's own (Fit, Knock, Injured, Unhappy, Out) plus a number or duration where there is one.
- Consumer provides the kind and the text.

### Stars

A player's rating: five stars in half steps, no number (`starsForOverall`, `potentialStars`).

- Filled `text`, empty `star-empty`. The filled stars carry the value; the empty ones are decoration.
- Player cards and the player page show stars only. A table may show the number beside them.
- Consumer provides the value in half steps (0–5) and an accessible label ("3.5 of 5 stars").

### StatTile

One stat: label, a big Archivo number, and a 6px bar whose solid fill is the current value and faint fill the ceiling.

- Only a player's four stats for his position group appear (`shownStats`); never the hidden ones.
- This week's training focus gets the `accent` edge, label and bar. 80+ may set the number in `pos`; his lowest stat in `muted`.
- Consumer provides label, value (0–100), ceiling and whether it is the focus.


## Cards

### PlayerCard (the pitch card)

One of the game's two player cards. This is the **pitch card**: a player in one 132×52 tap target, for anywhere he is part of your side (Matchday ▸ Lineup, the squad list, the bench, swaps). The other is `PlayerTierCard`, the collectable face used in Card Week and Recruit.

- Pixel portrait slot, name, stars, position code, fitness dot, and a C or K tag for captain and kicker.
- The portrait is the game's generated pixel face (`portraitDataUrl`) on `raised`, 34px wide. Edge is `line-2`.
- The fitness dot is `fit-good`, `fit-ok` or `fit-bad`; the player page and lists say the word.
- Tap opens his page; long-press or a Swap affordance starts a swap.
- Consumer provides the portrait, initial and surname, rating, position code, fitness and roles. A long name truncates with an ellipsis, never wraps.

#### Which card

| You are showing | Use |
|---|---|
| Your own players, in a lineup or list | `PlayerCard` (pitch card) |
| A player to sign, pick or collect (Card Week, Recruit, a draft pick, the album) | `PlayerTierCard` |

### PlayerTierCard (the tier card)

The second of the game's two player cards: the collectable **tier card** face from Card Week, Recruit, draft picks and the album (`src/ui/cards`, `nrl-cardpart`). 148×208, with a 62×86 mini for the hand tray and a face-down back. For your own players in a lineup or list, use `PlayerCard` (the pitch card).

#### Anatomy

- **Frame** (2px, 12px radius) = tier. **Band** and the art's glow = card family. A player card is always family Squad (`family-squad`).
- **Band**: the card type and position, Oswald 600 11px caps on the family colour, `ink` text.
- **Art**: position in `display` 19px on an `ink` chip top left; the tier word bottom right (`tier-rare-tag`, `tier-gold-tag`); the pixel portrait, drawn on whole pixels.
- **Body**: name (Oswald 700 14px caps, two lines at most), stars and overall, age and wage with a cap pill (`pos` fits, `neg` over), one trait line in `muted`.
- **Foot**: the family promise and the price chip (`num` 700).

#### Tiers come from stars (docs/specs/star-bands.md)

| Tier | Stars | Frame | Card Week fee (Local) |
|---|---|---|---|
| Common | up to 2½★ | flat `tier-common` | $8k |
| Rare | 3 to 4★ | silver gradient | $16k |
| Gold | 4½ and 5★ | gold gradient, a soft sheen on the art | $24k |
| 5★ | 5★ exactly | full holo frame and a faster foil sweep, no new word | as Gold |

- Tier is his stars today, never his potential. He re-tiers the moment he crosses a band; a frame change is shown once, in the week summary. An album card keeps the tier it was printed with.
- Only player cards use star bands. Staff, facilities, plays and sponsors keep their own tier.

#### Rules

- Selected lifts 10px with a white ring. Locked or unaffordable shows a `neg` reason under the art and drops the foil.
- The foil sweep stops under reduced motion.
- The back is the same for every card: `tier-common` frame, navy stripes, an orange keyline and BIG COACH. It never shows a tier.
- The frames are gradients, so they live in `bundle.css` (`.bc-tcard[data-tier]`), not in tokens.

### EmptyState

A list with nothing in it yet says what will appear and when; a locked tile says what unlocks it.

- Empty: an Oswald caps title and one plain sentence. No illustrations, no jokes.
- Locked: the title in `muted`, the unlock condition in `neg`, a dashed `line` edge. It is not tappable unless tapping explains more.
- Consumer provides the title and the line.


## Navigation

### Dock

The game's navigation: the week, five tabs, and Play Week. Decided 12 December 2026 (`docs/specs/club-dock.md`, #1377–#1379); it replaced CLUB · SQUAD · LEAGUE · BUILD · OFFICE.

**SQUAD · TRAINING · MATCHDAY · SEASON · CLUB.** There is no home tab: the grounds are home, and tapping the open tab again closes its sheet.

| Tab | Segments |
|---|---|
| SQUAD | Players · Recruit |
| TRAINING | Drills · Kit bag |
| MATCHDAY | Lineup · Game plan · Plays |
| SEASON | Events · Fixtures · Ladder · History |
| CLUB | a tile sheet: Build, Sponsors, Supporters, Finance, Staff & Board, Contracts, Kit & colours |

#### Two forms

- **Rail**, down the left, on a landscape phone (under 430 tall, 740+ wide, Normal text): 4px in from the edge, as wide as MATCHDAY, the week at the top, Play Week at the foot. Sheets open beside it at full height.
- **Bottom bar** everywhere else, and at Large and Larger text: 64px tall, 12px off the bottom and sides.

#### Around it

- Top left: the **resource strip** (cash in `money`, then the club's stock). It is not part of the dock.
- Top right: **✉** (the inbox: decisions, then news) and **⚙** (Guide, Settings, Save & quit). While a decision waits, ✉ becomes a red pill: "✉ 1 TO ANSWER".
- Nothing is pinned to the grounds.

#### Rules

- `ink` at 97%, 16px radius, a 1px `line` edge and `shadow-chip`.
- Tabs in Oswald 16; the open one has a `raised` fill, `accent` text and a 2px `accent` bar under its label (the bar is the cue that works without colour). A tab that wants a look gets the 8px `alert` dot; dots never become counts.
- Play Week is the screen's orange primary, with a sub-line (the opponent). While a sheet with its own primary is open it turns `raised`.
- A decision due this advance turns it `alert` with white text: ANSWER 1 FIRST ▸, the decision's title as the sub-line.
- While placing a building, PlacementBar replaces the dock.

### ScreenHeader

The top of every sheet: back (named for where you came from), an Archivo title, one line of context, controls on the right.

- Back reads "◂ Club" (the tab or sheet it came from), not "Back". The title is the screen's noun in caps.
- One context line in `body` `muted`, from game state.
- Controls: segmented filters or a sort; never the screen's primary, which lives in the dock or the sheet's foot.

### PlacementBar

Replaces the dock while placing a building: its name, a hint, Cancel and Build here.

- Build here stays disabled with its reason until a valid spot is picked. Green spots on the grounds mean valid; say so in the hint.
- Cancel returns the dock exactly as it was.


## Feedback

### Toast

A short message top-right for about 3 seconds, its bar coloured by kind: info `muted`, good `pos`, problem `alert`.

- Undo only where the action can be taken back; a 2px `accent` bar along the foot runs down with the offer. The label stays "Undo".
- The coach's lines carry his Coach tag and are set in italics.
- One sentence, from game state. No emoji, no exclamation marks except the coach's.

### ConfirmDialog

A title, one line and two buttons, primary on the right: decisions before advancing, start over, delete a save, release, open everything, a long advance.

- The title asks or states in caps; the line says what will happen, with the number.
- Destructive confirms use the danger button and a second tap ("Really release?"), never orange.

### RotateCard

Shown while a phone is held upright: the game is landscape-only.

- `ink` ground, the phone outline, "Turn your phone sideways" in display caps, the short wordmark under it.
- Nothing else: no buttons, no tips.


## Match

### MatchHud

The live match's scoreboard and its moment banner, over the pitch.

- Scoreboard: team codes in Oswald with the `home`/`away` stripe, scores in `score` on `raised` boxes, the clock in `num`. Your team carries ★.
- Moment banner: the word (TRY, GOAL!, FIELD GOAL!, FULL TIME) in display caps on `accent`, then who and what in two lines. It shows for a beat and goes; under reduced motion it appears and disappears without sliding.
- Match words are the game's own: TRY, GOAL!, MISSED!, ON!, COOKED!, RUN DOWN!. "COOKED!" is a player's spent legs, earned in the sim.


## Screens and applications

### TitleScreen

The title screen at the reference size, 844×390 landscape: icon and wordmark A left with the parent line, save slots right.

- `ink` ground. The last-played slot gets the `accent` edge and the only orange button.
- "A STRAIGHT COOKED GAME" replaces "A SUPERCOOKED GAME".
- Club names and progress come from the saves; sample data here.

### StoreListing

The store feature graphic and the shape every key-art piece follows: wordmark and one plain line left on `ink`, the pixel pitch large on the right.

#### Rules

- One picture: the pitch (or a match moment in the game's pixel art). No photos, no real players, no real club colours or logos.
- The sentence says what you do, in the game's words. No superlatives, no "ultimate", no "official".
- The parent line sits under it. The store copy carries the disclaimer: "Not affiliated with or endorsed by the NRL, its clubs or players."
- Name in store titles: "Big Coach: Rugby League".


## Social

### SocialLockups

The fixed parts every Big Coach post is built from. Templates: `SocialAnnouncement`, `SocialUpdate`, `SocialMatchMoment`, `SocialDevLog`. Rules: `social.md`.

- **Corner tag**: app icon (88px, 20px radius) and the one-line wordmark with the sport line, top left inside the safe zone. On `cream`, BIG and the sport line go `navy`.
- **Type chip**: white with `navy` text (a `navy` chip on cream): ANNOUNCEMENT, WHAT'S NEW (with the month), DEV LOG (with the number). Match moments use the moment banner instead.
- **Sign-off**: a hairline, then "A STRAIGHT COOKED GAME" left and play.straightcooked.com right, at the foot of the safe zone.
- **Profile picture**: the app icon on `ink`; its art sits inside the circle crop.
- Build at 1080 wide with `.bc-post` (add `.is-story` for 9:16); add `.show-safe` to check a board.

### SocialAnnouncement

The post for news: a launch, a date, a new platform. `ink` ground, the game's pixel art full bleed across the top and fading into `ink`, then the type chip, the headline and one sentence. Sign-off at the foot.

- Art: the grounds or a match frame from the game, never a mock-up or photo. Crop it so the pitch runs corner to corner.
- Headline: `post-headline`, two lines, the news words in `accent`.
- Lede: `post-body`, one or two sentences, `text-2`.
- See `social.md` for formats, safe zones and copy rules.

### SocialUpdate

The post for a release or a feature. `navy` ground, the "What's new" chip with the month, a headline, one real screenshot and up to three one-line changes.

- Screenshot: the game at 844×390 (or a crop of it), 24px corners, no device frame, no arrows or captions over the UI.
- Changes: `post-body` 500, one line each, three at most, ▸ in `accent`.
- On 9:16 add one sentence under the headline.

### SocialMatchMoment

The post for a moment from a real match: a try, a hit, a field goal. The match frame full bleed, the game's own scoreboard and moment banner (`MatchHud`) at post size, and one line from Mick.

- The frame is a real capture from the sim. Don't stage, paint over or add players.
- Moment words are the game's own: TRY, GOAL!, ON!, COOKED!, RUN DOWN!.
- Clubs and players are the game's fictional ones. Never a real club, player, kit or score.
- For a reel, the first frame uses this layout; the clip plays under the same corner tag.

### SocialDevLog

The post for building in public: why something changed, a work-in-progress look, what's next. `cream` ground so it reads as a note from the studio, not an ad. Numbered (#12) so the series is easy to follow.

- On cream: `navy` text, orange only in COACH and as `accent-deep` in the headline (24px and up).
- Picture: pixel art from the game in an `ink` or grass frame, scaled on whole pixels (2×, 3×, 4×).
- Copy: first person plural, plain, specific. Say the problem and the fix in two sentences.
- Signed: the person's first name and Straight Cooked.
