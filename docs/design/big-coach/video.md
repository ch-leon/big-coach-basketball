# Big Coach video

How Big Coach makes video: reels, stories, shorts and feed videos. **Every social post is a video by default.** The stills in `social.md` and the `Social*` components are a video's cover frame and end card; the footage in between comes from the game.

This page is written so a person or an agent can make a finished video from it without asking. Read it with `README.md` (brand, colour, type, voice) and `social.md` (formats, safe zones, the parts every post is built from). Where this page and those differ on video, this page wins.

## Rules that never bend

1. **Only the game's own footage.** Real captures from the build. No stock, photos, AI-generated images or video, 3D renders, or players drawn in another style.
2. **Never fake the sim.** Scores, clocks, names and results on screen are exactly what the game produced. Don't edit a score, splice two matches into one, or caption a moment that didn't happen.
3. **Fictional clubs and players only.** Never a real club, player, kit, logo, ground, competition or score. Never "NRL".
4. **Pixel art scales on whole pixels or not at all.** No fractional upscaling, no smooth zooms, no blur, no motion blur, no sharpening, no filters on the game image.
5. **Hook in the first second.** No logo intro, no title card that waits.
6. **It works with the sound off.** Every word that matters is on screen.
7. **One orange idea.** COACH, the moment banner or the headline's key words. Nothing else orange.
8. **End on the end card,** then loop cleanly back to the first frame.
9. **No music you don't own.** No trending tracks, no library music, no AI voice that imitates a real person.
10. **Plain words.** The game's voice (`README.md` › Voice): dry, short, no hype, no emoji in the video.

## Formats and export

| Deliverable | Size | Use |
|---|---|---|
| Master, 9:16 | 1080×1920 | Reels, Stories, TikTok, YouTube Shorts |
| Feed cut, 4:5 | 1080×1350 | Feed video on Instagram, Facebook, LinkedIn, X, Threads |
| Cover | 1080×1920 PNG | The 9:16 template from the matching `Social*` component |

- Edit the 9:16 master first. The 4:5 cut is the same edit, recropped, with type moved to the 4:5 safe zone. Never stretch one into the other.
- 30 fps, H.264 MP4, AAC audio at 48 kHz. Constant frame rate.
- Loudness about −14 LUFS integrated, true peak no higher than −1 dBTP.
- Burn the captions into the picture and also deliver them as an `.srt` file, for platforms that take one.

## Safe zones on video

Same as `social.md`, plus where captions go.

- **9:16:** 240 clear at the top, 400 at the bottom, 140 on the right, 72 on the left.
- **4:5:** 72 all round.
- **Corner tag** (icon and BIG COACH): top left, inside the safe zone, for the whole video. It doesn't animate.
- **Captions band (9:16):** the two caption lines sit with their bottom edge at y 1500, never lower.
- **Headline band (9:16):** y 260 to y 660 when the game picture sits in the middle (framing B below).
- The game picture bleeds to every edge. Words never leave the safe zone.

## Framing a landscape game in a portrait video

The game is landscape (844×390). Pick one framing per shot. **Never** letterbox it on a blurred copy of itself.

**A · Crop the world (default).** For match moments, the grounds and timelapses. Capture the game at 5× (Playwright `deviceScaleFactor: 5` on an 844×390 viewport gives 4220×1950), then cut a 1080×1920 window from it at 1:1, following the action. Each game pixel stays a whole block. Move the window in whole pixels: pan by cutting, or slide at constant speed. No easing on a pixel-art pan.

**B · The screen in the middle.** For features, updates and the interface. Capture at 2× and scale the whole screen down to 1080 wide (about 1080×500; scaling down is fine). It sits centred at y 700 to 1200 with 24px corners and a `line` edge, on `navy`. Headline above in the headline band, captions below. Show taps as a 64px white ring that appears in 120ms and fades in 180ms. No cursor, no hand icon, no arrows.

**C · Whole-step zooms.** To go closer, cut between 1×, 2× and 3× crops of the same 5× capture. A zoom is always a cut, never an animated scale.

## Motion language

The game's own timing is the edit's timing.

| What | How |
|---|---|
| Cuts | Hard cuts, on the beat. A shot holds 0.5–2 s; a moment you want read holds 1.5–3 s. |
| A word or banner landing | Appears at 115% and settles to 100% in 120 ms (`dur-press`), with a 2-frame white flash (the game's 40 ms hit flash) on the biggest moment only. |
| Panels, chips, captions | Slide 24px into place in 180 ms (`dur-sheet`), or simply cut on. |
| Text on screen | Cut on a line or a word at a time. No typewriter effect, no bouncing letters. |
| Scene change | Hard cut. At most once a video, a pixel wipe: 16px blocks across 6 frames. |
| The logo and corner tag | Never animate. The end card's lockup may land once (120 ms), nothing more. |

Never: crossfades over pixel art, glitch or VHS effects, 3D flips, spins, shakes (except the game's own camera shake on a hit), parallax layers cut from pixel art, slow pushes in (Ken Burns), confetti, light leaks, stickers or emoji.

## Words on screen

- **Hook card (first second):** at most 6 words, Archivo Black caps, 96–128px, white with one phrase in `accent`. It is the whole idea of the video: "THIS IS HIS FIRST GAME", "BUILT IN 12 WEEKS", "THE TABS MOVED".
- **Captions:** Inter 600, 44px, sentence case, white on an `ink` chip at 85% opacity, 16 × 24px padding, `radius-inner` corners. Two lines at most, about 32 characters a line. They change with the speech or the beat, never faster than 1.2 s a caption.
- **Mick's lines:** MICK in Oswald 700 caps before the line, then the line in Inter italic. One per video at most. Use lines from the game, or new ones that pass the Voice rules.
- **Numbers** (scores, money, weeks) are JetBrains Mono or the game's own scoreboard. When a number changes, it cuts. Never a rolling counter.
- **The match HUD:** use the game's scoreboard and moment banner as captured, or rebuild them at post size from `MatchHud` and `social.md`. The moment words are the game's own: TRY, GOAL!, MISSED!, ON!, COOKED!, RUN DOWN!.

## Sound

- **The game's own sound** first: the crowd bed, the tackle and try effects, the whistle and the full-time stings. Record them from the game, in sync with the capture.
- **Music:** the anthem Le made for the game, "Powerplay" (instrumental) and "Big Coach" (with vocals). It is the only music. Cut it on the beat; the hook of "Powerplay" suits 10–20 s reels.
  - **The anthem's licence is still open.** It was made with Google's Gemini music tool, and commercial use hasn't been confirmed yet (the game's decision log, "Anthem music plays only at the big moments"). Until it is, ask Le before any video uses it, and never use it in a paid ad.
  - Without the anthem, use the game's sound alone. That is always allowed.
- **Voiceover:** none by default. If a dev log has one, it is a real person from Straight Cooked in their own voice. No synthetic voices.
- Music sits about 8 dB under any speech. The crowd sits under the music except on the moment itself.

## The end card

The last 2 s (60 frames) of every video:

- `ink` ground. The logo centred: app icon above the stacked wordmark A, about 560px wide.
- The parent line under it ("A STRAIGHT COOKED GAME"), then play.straightcooked.com in `post-micro`.
- At launch only: an `acid` sticker reading OUT NOW, top right of the lockup.
- Sound: the last hit of the music or the full-time whistle, then a hard cut back to frame 1, so the loop is seamless.

## Cover frame

The cover is the matching template from `social.md` (`SocialAnnouncement`, `SocialUpdate`, `SocialMatchMoment`, `SocialDevLog`), in 9:16, filled in for this video. The profile grid shows its middle 3:4, so the headline sits between y 240 and y 1680.

## The videos

Every video is one of these. Timings are for the 9:16 master.

### Match moment · "Watch it play out" · 10–15 s

The try, the hit, the field goal, the comeback. The most-made video.

| Time | Picture | Words and sound |
|---|---|---|
| 0–1 s | Framing A, the moment's best frame frozen (the ball going down, the hit) | Hook card. A crowd swell. |
| 1–8 s | The play in real time, from the set before, framing A | The score as the game shows it. Game sound. |
| on the moment | The moment banner lands (TRY), 2-frame flash | Crowd peak. Music hit if the anthem is cleared. |
| +2–3 s | A 2× cut on the scorer, or the replay if the game shows one | Mick's line as a caption. |
| last 2 s | End card | |

### Club · "Paddock to stadium" · 15–20 s

The grounds growing from an empty field over a season. Satisfying and easy to loop.

| Time | Picture | Words and sound |
|---|---|---|
| 0–1 s | The finished grounds, framing A | Hook: "BUILT IN 12 WEEKS" (the real number from the save). |
| 1–14 s | The same view, week by week from an empty field, one cut per week on the beat | The week counter in the corner (from the game). Music or the build sounds. |
| 14–17 s | Back on the finished grounds, a 2× cut on the stand | One caption from Mick. |
| last 2 s | End card, cut so it loops to the start | |

Capture: one save, the same camera every week, the UI hidden.

### Decision · "Coach's call" · 15–25 s

A decision from the ✉ inbox, the pick, and what came of it. Where the dry humour lives.

| Time | Picture | Words and sound |
|---|---|---|
| 0–1 s | The decision's title, as a hook card | Hook from the decision ("THE SPONSOR WANTS A MASCOT"). |
| 1–6 s | The decision in the inbox, framing B | The choices as captions. |
| 6–8 s | The tap on the pick | Tap ring. A click. |
| 8–18 s | What happened: the result screen, the money, the match | Captions with the numbers the game showed. |
| last 2 s | End card | |

### Update · "What's new" · 15–20 s

A release or a feature, shown working.

| Time | Picture | Words and sound |
|---|---|---|
| 0–1 s | The new thing on screen, framing B | Hook: what changed, in 3–5 words ("FIVE TABS. ONE INBOX."). |
| 1–15 s | Up to three changes, each shown being used, 3–5 s each | One caption per change, the same words as the post's list. |
| last 2 s | End card | |

### Announcement · 6–12 s

A launch, a date, a platform. Short.

| Time | Picture | Words and sound |
|---|---|---|
| 0–1 s | The grounds or a match frame, framing A | The headline lands (from `SocialAnnouncement`). |
| 1–8 s | Three or four of the best shots from the game, one per beat | One line of detail as a caption. |
| last 2–3 s | End card, with OUT NOW at launch | |

### Dev log · 30–60 s

Building in public: why something changed, what's next. Signed by a person.

| Time | Picture | Words and sound |
|---|---|---|
| 0–1 s | The before, framing B | Hook: the problem in 6 words ("DRILLS WERE THREE MENUS DEEP"). |
| 1–40 s | Before and after, side by side or cut between, framing B; work in progress welcome | Captions carry the story, two or three sentences in all. Optional voiceover by the person signing it. |
| near the end | A `cream` card with the name: "Le · Straight Cooked" | |
| last 2 s | End card | |

## Getting the footage

The game is in the repo `ch-leon/nrl-sim` and runs locally (`npm ci`, then the dev server).

- **Matches:** the match lab replays a match exactly: `/#lab?seed=7&home=<club>&away=<club>&tick=120`, or a Flag code copied from the lab (`/#lab?flag=…`). Find a good moment once, then re-capture it as often as you need. Hide the lab panel before recording.
- **Club and screens:** play from a save; the title screen's "I've played before" path starts a season quickly. Hide anything a viewer shouldn't see (debug panels, the build number).
- **Recording:** Playwright with an 844×390 viewport: `deviceScaleFactor: 5` for framing A, `2` for framing B. Record frames at 30 fps or the page's video, and the game's audio alongside.
- Keep every raw capture with its seed or save, so a video can be redone.
- Stock captures for quick posts are in `assets/social/`; a new video should still use fresh footage of what it shows.

## Making one: the brief

Before editing, write this brief and keep it with the files:

```
Video type:        Match moment | Paddock to stadium | Coach's call | What's new | Announcement | Dev log
The one idea:      (one sentence)
Hook (≤ 6 words):
Source:            lab seed or Flag code, save file, build date
Length:            (seconds)
Music:             game sound only | anthem (Le cleared it on <date>)
Captions:          (each caption, in order)
Mick's line:       (optional, one)
Post caption:      (social.md › Copy: first line the news, two short sentences at most, up to three hashtags)
Alt text:          (one sentence)
```

## Files to deliver

Name them `bc-<type>-<yyyymmdd>-<slug>`, for example `bc-moment-20261220-moana-try`:

- `…-9x16.mp4` and `…-4x5.mp4`
- `…-cover.png` (1080×1920)
- `…-captions.srt`
- `…-post.txt`: the post caption, hashtags and alt text
- `…-brief.txt`: the brief above

## Check before handing over

- [ ] The first frame is the hook: no logo, no blank, no fade in.
- [ ] With the sound off, the idea still lands.
- [ ] Every word is inside the safe zone, on both the 9:16 and the 4:5 cut.
- [ ] Nothing on screen is under 26px at 1080 wide.
- [ ] Every number matches what the game showed.
- [ ] No real club, player, kit, logo, competition, "NRL", or real score.
- [ ] Pixel art is crisp: no soft edges, no smoothing, no fractional zooms.
- [ ] One orange idea. No emoji, no hype words.
- [ ] End card is 2 s, and the loop back to frame 1 is clean.
- [ ] Music is the game's sound, or the anthem with Le's go-ahead for this video.
- [ ] Loudness is about −14 LUFS; it never clips.
- [ ] Captions file, post caption and alt text are written.

## Left to a person

Agents make the files. A person at Straight Cooked does these:

- Posts and schedules, and answers comments.
- Says yes to anything about dates, prices, platforms or launch timing.
- Clears music use until the anthem's licence is settled.
- Signs a dev log.

## Other Big Coach games

The same rules, framings and formulas for every Big Coach game. Only the sport line in the corner tag, the footage and the moment words change (see `family.md`).
