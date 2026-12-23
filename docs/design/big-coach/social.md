# Big Coach on social

How Big Coach looks on social: the formats, the parts every post is built from, the four post types, and how the posts talk. **Every post is a video by default** (`video.md`): the templates here are its cover frame and end card, and stills are the exception. The accounts are the game's own (Big Coach: Rugby League), signed "A Straight Cooked game". Templates live in components `SocialAnnouncement`, `SocialUpdate`, `SocialMatchMoment` and `SocialDevLog`; the fixed parts in `SocialLockups`; the styles in `bundle.css` (`.bc-post`).

## Formats

| Format | Size | For |
|---|---|---|
| Portrait 4:5 | 1080×1350 | Feed posts and carousels (Instagram, Facebook, LinkedIn, X, Threads) |
| Story 9:16 | 1080×1920 | Stories, reels and TikTok covers, Shorts |

- Design at 1080 wide and export PNG at 1×. Every size in this guide is in those pixels.
- A carousel is 4:5 on every slide; the first slide carries the headline, the rest drop the corner tag and keep the sign-off on the last slide only.
- Video is the default. Its master is 9:16 at 1080×1920, cut to 4:5 for the feed; the cover is a template from this kit. Everything about making it is in `video.md`.

## Safe zones

- **4:5**: a 72 margin all round. The profile grid shows a 3:4 crop (about 34px off each side), so 72 keeps type whole.
- **9:16**: 240 clear at the top (account name, progress bar), 400 at the bottom (caption, sound, buttons), 140 on the right (like, comment, share). Left margin 72.
- Pictures bleed to every edge. Words, chips, the tag and the sign-off stay inside the safe zone.
- Check a board with `.show-safe`; it draws the zone as a dashed red line.

## The parts (component `SocialLockups`)

1. **Corner tag**, top left, on every post: the app icon (88px, 20px corners) and BIG COACH with RUGBY LEAGUE under it. On `cream`, BIG and the sport line go `navy`.
2. **Type chip**, one per post: ANNOUNCEMENT, WHAT'S NEW (with the month), DEV LOG (with the number). White with `navy` text; `navy` with `cream` text on a cream post. Match moments use the game's moment banner instead.
3. **Headline**: `post-headline` (112px; `post-headline-story`, 128px, on 9:16), Archivo Black caps, two or three lines. The words that carry the news go `accent` (`accent-deep` on cream).
4. **Copy**: `post-body`, 36px Inter, `text-2` on dark grounds, one or two sentences. Lists: three items at most, ▸ in `accent`.
5. **Sign-off**, at the foot of the safe zone: a hairline, "A STRAIGHT COOKED GAME" left, play.straightcooked.com right.
- Nothing on a post is under 26px (`post-micro`). That is 13px on a phone showing the post 540 wide.
- Gaps between parts are 32. Don't add boxes, borders or badges beyond these.

## The four posts

| Post | Ground | Picture | Use it for |
|---|---|---|---|
| Announcement | `ink` | the game's pixel art, full bleed at the top, fading to ink | launches, dates, platforms, big news |
| Update (What's new) | `navy` | one real screenshot, 24px corners | a release or a feature |
| Match moment | the match frame, full bleed | a real capture from the sim, with the game's scoreboard and moment banner | a try, a hit, a field goal, a comeback |
| Dev log | `cream` | pixel art in a frame, on whole pixels | building in public: why something changed, what's next |

As videos, these four join two more formulas, "Paddock to stadium" and "Coach's call" (`video.md` › The videos).

Keep the mix roughly even through a month, and never two announcements in a row.

## Colour on a post

- One orange idea a post: COACH in the tag and the headline's key words. A match moment's TRY banner counts as the headline.
- Status colours (`pos`, `neg`, `alert`) only where the game would use them: the scoreboard's away stripe, a ✉ pill in a screenshot.
- `acid` may mark a launch sticker on an announcement ("OUT NOW") and nowhere else.
- Cream posts: `navy` text, orange only as `accent-deep` at 24px and up or in COACH.

## Pictures

- Only the game's own art: captures from the build, the app icon, sprites from the art pipeline. Stock captures are in `assets/social/`. No photos, stock, 3D renders, AI images or players drawn in another style.
- Pixel art scales on whole pixels (2×, 3×, 4×) with nearest-neighbour. A screen capture at 2× can be cropped but not smoothed or sharpened.
- Screenshots are real screens at 844×390 or a crop. No device frames, no arrows, no circles, no fake UI.
- Never real clubs, players, kits, logos, grounds or scores. Clubs and players in posts are the game's fictional ones.

## Copy

- **Captions** speak as the game, in Mick Dorney's voice when the post is about a match (dry, short, the joke in the detail) and as the studio ("we") for announcements, updates and dev logs.
- First line of a caption says the news in plain words. Then at most two short sentences.
- Name: "Big Coach: Rugby League" the first time, then "Big Coach". Studio: "Straight Cooked", two words.
- Hashtags: up to three, at the end: #BigCoach plus one or two plain ones (#RugbyLeague, #IndieGame, #PixelArt). Never a club or competition's hashtag.
- No emoji in the art. In captions, none is best; one at most, never in place of a word.
- No hype words ("ultimate", "epic", "insane"), no "users", nothing that sounds official or affiliated.
- Alt text on every image and video cover: what's in the picture, in one sentence ("A Big Coach player scores a try beside the posts, pixel art").
- The bio and every store link carry the disclaimer: "Not affiliated with or endorsed by the NRL, its clubs or players."

## Profile

- Picture: the app icon on `ink`; its art sits inside the circle crop.
- Name: Big Coach: Rugby League. Handle: the shortest free form of bigcoach.
- Bio: "A rugby league club in your pocket. A Straight Cooked game." then the link and the disclaimer.
- Cover or banner (where a platform has one): `ink`, the grounds pixel art right, the wordmark left, as `StoreListing`.

## Other Big Coach games

Every Big Coach game uses this kit unchanged. Only the sport line in the corner tag, the art and the match words change (see `family.md`).

## Public launch CTA

Use **Join the waitlist** as the only public CTA on pre-launch social posts.
Point it to [the Big Coach waitlist](https://straightcooked.com/#waitlist).
Do not invite people to test a build or play a demo in public post copy,
covers or end cards. Swap the placeholder URL in the design templates before export.
