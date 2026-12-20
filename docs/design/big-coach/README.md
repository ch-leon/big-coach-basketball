# Big Coach: Rugby League — brand book

The brand book, design system and social and video guides for the game. This folder is the source of truth that people and agents read; the visual version (previews of every component, the logo files and the four social templates) is the Big Coach design system on claude.ai, with a canvas of ready-to-edit social posts beside it. Keep them in step: a change here goes there too, and the other way round.

| File | What it covers |
|---|---|
| `README.md` | This brand book: name, logo, app icon, colour, type, the pixel layer, voice, UI rules, layout |
| `family.md` | The other Big Coach games and what they share |
| `social.md` | Social posts: formats, safe zones, the parts every post is built from, copy |
| `video.md` | Video, the default for every post: framings, motion, sound, six video formulas, the brief and the checklist |
| `components.md` | Every UI part's guidelines (the previews are in the design system) |
| `tokens.json` | Colours, type styles, spacing, radii, shadows and durations, with what each is for |
| `bundle.css` | The parts as CSS (`bc-*`, matching the game's `nrl-*`), every value read from a token |
| `logos/` | Wordmark A as outlined SVGs: stacked, stacked on light, one line, short |
| `assets/family/` | The Big Coach family icons (rugby league, its small cut, and the proposed soccer, basketball and hockey), 768px PNG on whole pixels |
| `assets/social/` | Real captures from the game for social posts and key art (see below) |

The app icon master is `src/art/appIcon.png`.

**Assets are an exception to the repo's no-screenshots rule** (`CLAUDE.md`), so that people and agents making content have the brand's pictures to hand. Keep it small: add a capture here only when it is a reusable brand picture, not for one post, and prefer fresh footage for each video (`video.md`).

- `social-grounds.png`: the club grounds, world only (no UI). Announcements, banners.
- `social-match-posts.png`: a match frame by the posts, players on the line. Match moments.
- `social-match-run.png`: open play, a run through the middle. Match moments, reels.
- `social-chibi.png`: a player sprite from the club setup screen, front view. Dev logs.
- `screen-club-rail.png`: the club screen at 844×390 (2×) with the rail, the strip, ✉ and ⚙. Updates, store screenshots.

Big Coach: Rugby League is a Kairosoft-style rugby league club manager for landscape phones: build the grounds, pick the side, and watch every tackle play out in pixel art. It is the first game in the **Big Coach** family, made by **Straight Cooked**. The look carries over from SuperCOOKED: navy and ink grounds, one orange, Archivo Black for the big moments. What is new is the pixel layer: the app icon, the pitch and the players are pixel art, and the brand now uses it on purpose.

This file is the brand book and the rules for anyone building screens, store art or marketing. `family.md` covers the other Big Coach games; `social.md` covers social posts and `video.md` the videos they are by default. Values live in `tokens.json`; the parts are in `components.md` and `bundle.css`.

## Name

- Full name: **Big Coach: Rugby League**, with a colon, in running text, store titles and the privacy page. Short name: **Big Coach**, once the sport is clear. Never "BigCoach" in copy (that is the manifest's `short_name` only), never "NRL Sim", never "the Big Coach".
- The studio is **Straight Cooked**, two words. The line under the logo reads "A STRAIGHT COOKED GAME".
- Never use "NRL", real club names, real players or club colours in the name, the art or the store listing. The disclaimer goes in Settings and every store listing: "Not affiliated with or endorsed by the NRL, its clubs or players."

## Logo

- The logo is the app icon plus **wordmark A** (component `Wordmark`): Archivo Black, BIG in `text`, COACH in `accent`, RUGBY LEAGUE in Oswald under it. Chosen December 2026; the pixel wordmark is retired.
- Versions: stacked, stacked on cream, one-line, and short (no sport line). Smallest: stacked 40px tall, one-line and short 24px. Below that, the app icon alone.
- COACH is always `accent`. BIG is `text` on dark grounds and `navy` on `cream`. Only the sport line changes between Big Coach games.
- Clearspace is the height of the C in COACH. Don't outline, stretch, rotate, recolour or add effects. Don't set the name in any other face.
- The parent line: "A" and "GAME" in `label` caps, `muted`; STRAIGHT COOKED in `display`, COOKED in `accent`. It sits under the wordmark on the title screen, the store art and the site, never inside the game's screens.

## App icon

- A pixel rugby league pitch on an orange plinth, on `ink` (`src/art/appIcon.png`). It is the only picture mark; there is no monogram or crest.
- Use the master at 64px and up. At 48px and under use the small cut (`assets/family/big-coach-rugby-icon-small.png`, proposed): two grass bands, one halfway line, thick posts.
- Keep the `ink` ground. Let the platform round the corners. No borders, gloss, shadow or text in the icon.
- Every Big Coach game builds its icon from the same template: see `family.md` and component `FamilyIcons`.

## Colour

The game is dark-only. Grounds, darkest to lightest: `ink` (dock, title, loading, match bars), `navy` (sheets), `panel` (tiles, cards), `raised` (secondary buttons, your row, the open tab).

- **One orange a screen.** `accent` marks the single next action (Play Week, Continue), the open tab, COACH and the home team. If orange is on more than about a tenth of a screen it stops meaning anything.
- Text on `accent`, `pos` and `win` is `on-accent` (navy), never white.
- **Status always comes with a word.** `pos` good (fit, gains, wins), `neg` watch (knocks, low cash, disabled reasons, destructive labels), `alert` bad (injured, out, the alert dot). A coloured dot alone never carries meaning.
- `alert` as small text only on `ink`, `navy` and `panel`; on `raised` use it as a dot or bar.
- Text colours: `text` for primary, `text-2` for secondary and unselected tabs, `muted` for labels and context. All pass 4.5:1 on every dark ground.
- `line` borders are decoration. A control is set apart by its fill or its `outline`, not by `line` alone.
- `cream` is the light ground for print and press. On it: `navy` text; orange only as the wordmark's COACH or `accent-deep` type at 24px and up (`accent` on cream is 2.4:1).
- Card families have their own colours (`family-squad`, `family-club`, `family-matchday`, `family-special`) for a tier card's band and glow, never for UI text.
- `acid` is for marketing stickers only. The pixel art has its own colours (`pitch-light`, `pitch-dark`, `chalk`, `plinth`, `plinth-shade`, `tunnel`); don't use them for UI.

## Type

Four faces, all on Google Fonts and self-hosted in the game:

| Family | Token | For |
|---|---|---|
| Archivo Black | `display` | Titles, scores, stat numbers, match moments (TRY), the wordmark. Caps, −0.02em. |
| Oswald 500–700 | `label` | Buttons, tabs, labels, names on cards. Caps, +0.04 to +0.12em. |
| Inter 400–600 | `body` | Sentences, list text, the coach's lines. Sentence case. |
| JetBrains Mono 500/700 | `num` | Money, the clock, ratings in tables, small numbers, codes. Tabular figures. |

- Use the type styles in `tokens.json`: `screen-title` for headers, `moment` for TRY and dialog titles, `stat-number` and `score` for hero numbers, `button`, `tab`, `name`, `label`, `body`, `money`, `clock`, `micro`.
- Money and the clock are always `num`. Hero numbers are always `display`.
- Text never goes under 13px except `why` (11px, a disabled control's reason) and `micro` (10px, the week line and position codes).
- Every screen still works at 667×375 and with the game's Large and Larger text settings.

## The pixel layer

The world is pixel art drawn in code: the grounds, the pitch, the chibi players (88×84 at half scale), portraits, hoardings and match highlights. The UI sits over it, flat and crisp.

- Pixel art is drawn on whole pixels at whole-number scales, nearest-neighbour. Never smooth it, never scale it by fractions.
- Signage inside the world uses the 3×5 font (component `PixelType`). UI text never does.
- Light comes from the upper left: lit faces in the base colour, shaded faces one step darker (`accent` → `accent-deep` on the plinth).
- Key art and store graphics use the game's own pixel art as the picture. No photos, no 3D renders, no illustrated players in another style.

## Voice

The game talks like the club's football manager, Mick Dorney: a calm, dry Aussie who has seen it all. Second person, present tense, short, plain.

- **Plain words.** "Need $18k", "Rep 50 needed", "Renew opens in his last season". Say the number.
- **Dry, not loud.** "Quiet week. Keep the paddock honest and the bills paid." "We're ahead on the books. Don't shout the bar with it. Lean weeks are coming."
- **The joke is in the detail.** "Six new names, coach. One of them can apparently catch."
- **Cooked is earned.** It means a player's spent legs (COOKED!), a heavy loss or the sack. It is never decoration, a rating or a button label.
- **No new jargon.** Use words the game already uses, or plain English. SuperCOOKED's verdict words (LOCK, BAIT, ELITE, MID) are not part of this game.
- Don't: hype ("ultimate", "epic"), emoji, exclamation marks outside the coach's lines and match moments, "users", or anything that sounds official.

## UI rules

1. One orange button a screen: the next thing to do. When a sheet with its own primary is open, Play Week turns secondary.
2. Disabled stays visible and says why, in `neg`, at 45–55% opacity.
3. Destructive is `neg` text on a `raised` button and takes two taps. Never orange.
4. Player rating is five stars in half steps, no number, on pitch cards and the player page. A tier card may add the overall beside the stars.
5. There are two player cards: the pitch card (`PlayerCard`) for your own side, the tier card (`PlayerTierCard`) for anyone you can sign, pick or collect. Don't mix them in one list.
6. Only a player's four stats for his position group appear anywhere.
7. Tabs inside a sheet: selected is white with navy text. Orange only for a screen's main switch.
8. Every feature that exists stays reachable. Move it to a tab, a sheet or a ⋯ menu; never drop it for space.
9. Touch targets are 44px or more. A field you type in is never under 16px.
10. Motion: presses 120ms (`dur-press`), sheets 180ms (`dur-sheet`). Under reduced motion, things appear in place and nothing slides.

## Layout and space

- Reference size: 844×390 landscape phone; the floor is 667×375. The game never runs upright (component `RotateCard`).
- Navigation is the dock (component `Dock`): the week, five tabs (SQUAD · TRAINING · MATCHDAY · SEASON · CLUB) and Play Week. On phones and tablets in landscape it stands down the left as a rail, including at Large and Larger text, and sheets open beside it at full height. This is the same in the browser and native apps. The rail narrows on smaller screens without shrinking the tap targets. On mouse-first screens the dock stays along the bottom. There is no home tab: the grounds are home.
- Top left: the resource strip (cash and stock). Top right: ✉ (inbox: decisions, then news) and ⚙ (Guide, Settings, Save & quit). Nothing is pinned to the grounds.
- Sheets sit 12px in from the edges with `radius-card` corners. Spacing steps are `space-1` (4) to `space-6` (24); radii run `radius-chip` (6) to `radius-sheet-top` (22), pills fully round.
- Shadows only where something floats: `shadow-chip` (dock, strip, ✉ and ⚙), `shadow-tray` (toasts, the calls tray), `shadow-modal` (dialogs).
- Focus is a solid 2px `accent` ring, 2px out from the control (5:1 or more on every dark ground).

## Components

Guidelines for each in `components.md` (previews in the design system), styled by `bundle.css` (classes `bc-*`, matching the game's `nrl-*`):

- Brand: `Wordmark`, `AppIcon`, `FamilyIcons`, `PixelType`
- Controls: `Button`, `Segmented`, `Switch`
- Status: `StatusPill`, `Stars`, `StatTile`
- Cards: `PlayerCard` (the pitch card), `PlayerTierCard` (the Card Week and Recruit face), `EmptyState`
- Navigation: `Dock`, `ScreenHeader`, `PlacementBar`
- Feedback: `Toast`, `ConfirmDialog`, `RotateCard`
- Match: `MatchHud`
- Screens and applications: `TitleScreen`, `StoreListing`
- Social: `SocialLockups`, `SocialAnnouncement`, `SocialUpdate`, `SocialMatchMoment`, `SocialDevLog`

## Iconography

- No icon font. The UI uses a few text glyphs: ▸ (go, Play Week), ◂ (back), ★ (rating, your team), ▴ (an open sheet), ⋯ (more), and the 8px alert dot.
- Everything else that needs a picture is pixel art from the game's art pipeline (portraits, gear, skills, honours), drawn on whole pixels.
- Never mix in line icons, emoji or a stock icon set.

## Applications

- **Title screen** (component `TitleScreen`): icon and wordmark left, the parent line under it, save slots right, on `ink`.
- **Store listing** (component `StoreListing`): wordmark and one plain sentence left, the pixel pitch large on the right, on `ink`. Title "Big Coach: Rugby League". The disclaimer in the description.
- **Screenshots**: real game screens at 844×390 or the store's landscape size. No device frames, no captions over the UI.
- **Site**: `ink` grounds, the wordmark, pixel art as the picture.
- **Social**: video first. Six video formulas made from real game footage (`video.md`); four post types in 4:5 and 9:16 that are their covers and end cards, or a still when one is needed (`social.md`). The profile picture is the app icon.

## Asset preview

![Big Coach stacked wordmark on light](logos/wordmark-stacked-on-light.svg)

[Stacked on dark](logos/wordmark-stacked.svg) · [One line](logos/wordmark-line.svg) · [Short wordmark](logos/wordmark-short.svg) · [Family icons](family.md)

![Big Coach club screen with the landscape navigation rail](assets/social/screen-club-rail.png)

[Club grounds](assets/social/social-grounds.png) · [Match at the posts](assets/social/social-match-posts.png) · [Open play](assets/social/social-match-run.png) · [Player sprite](assets/social/social-chibi.png)
