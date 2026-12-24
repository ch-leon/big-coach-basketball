# Match intros (#1766, #1784)

A broadcast opening for each half: an animated opener, then both sides run out of the tunnel to their spots for the
kick-off. Leon asked for it on 23 Dec 2026 ("a little cinematic intro … almost like in NBA games or NRL
games", and "2nd half needs something similar. At the moment players just appear and it starts").
Presentation only: the match sim, its dice and its results are untouched.

## What plays

| When | Opener | Run |
| --- | --- | --- |
| A big game | 13.4 s: matchup, key men, keys to the game, a quiet moment, then the burst | 3.7 s |
| Any other match | 3 s: matchup, then the burst | 3.7 s |
| The second half | 3.3 s: the score and one line, then the burst, while the break plays out | 3.2 s |
| Either half at ×4 or ×8 | Before the match as above; none at half-time | 1.5 s |

**Big games** (Leon, 23 Dec 2026: "big games only"): finals, round 1, and the first time the club meets
an opponent. A save keeps past seasons' leagues but not their draws, so having finished a season in a
league counts as having met its clubs (`metBefore`). In a first season most of the first half of the
draw is therefore new clubs, and gets the full intro.

- **Matchup:** club colours, ladder place and record, form, then round, ground and weather.
- **Key men:** each side's best-rated man on the sheet, his position, rating and top trait.
- **Keys:** the two plans off the approved counter matrix, then the weather or their danger man, then a line from Mick. They describe the plans; they never give odds.
- **Second-half line** (`halfLine`): too many errors, then no line breaks when not in front, then the score.

No intro: a match resumed part-way through (its second half still gets one), the prologue's reunion, the lab,
and golden point, which keeps its huddle. A match left before the kick-off was taken starts again from its intro.

## The three openers

Leon tried a mock-up of three on 23 Dec 2026 and liked them all ("let's do all three. We can just randomize them or
rotate them"), with the doors and the zigzag drawn crisper and the fire kept. They play in turn, so none comes up
twice running; the last one is remembered on the device (`nrlsim.matchOpener`). The second half uses its first half's.

- **Shed doors** (`shed.ts`): two steel doors in the clubs' colours slam shut on the beat, open on the key men in the
  shed, shut again for the keys, then blow open.
- **Lights out** (`night.ts`): the ground goes dark, spotlights find each side, then the light towers bang on one by one.
- **Head-on** (`clash.ts`): both packs charge in and meet on a bolt down the middle, which cracks and shatters.

All three end the same way: fire and sparks over the live pitch for 3.2 s as the sides run out. Taps go through to the match.

They are drawn in code in `src/ui/openers/`. The art is on a grid of whole pixels, about 422 × 195, scaled by a
whole number so edges stay hard; words go over it at the screen's own sharpness. The players are the match's own, painted
off the main thread. Every beat is in `beats.ts`, in seconds, and sits on the music.

## Getting out of it

A tap anywhere, Skip, Back, Escape, Enter or Space ends the opener and the sides run out. A tap on the
pitch during the run puts them on their spots. The first 350 ms ignore taps, so a double tap on Play Week does not skip it.

The opener also covers the "Kick-off…" wait while the ground is painted, and holds on its last moment if the
paint is slower.

## How it holds the match

`LivePlayback` holds the runner on the kick-off tick (`stageRunOn`), draws the sides running from the
tunnel on halfway (`runOn.ts`, a pure function of the snapshot and the time), then lets go. For the second
half `armRunOn` waits for the break to finish and holds its first tick; the coach's kick-off choice and the Plan chip
wait too. `tests/match/view/runOn.test.ts` plays a match with and without it and compares every event.

With reduced motion, or where a canvas can't be had, the same words come up as still cards on the same beats, and the
players fade in on their spots. A screen reader gets those cards either way.

## Music

The band is already in when the opener starts (Leon, 23 Dec 2026: "the music doesn't start quick enough … start the
music at a later point so it's already at a higher beat"), and the big riff lands as the sides run out (`hit` in
`MUSIC_CUES`). An ordinary match plays the last 3 s before the riff; a skip jumps to it. "Scrum Call" plays before the
match and at the second half; finals keep the anthem, also with the band in. The next match's track is loaded while
the player is still in the club, so it starts on time. Cuts: `scripts/music-cuts.sh`. The cut points and beats were
picked from volume levels, not by ear. Move a cut and move `beats.ts` with it: `tests/ui/openers.test.ts` checks the hits agree.

## Automation

A browser driven by automation goes without the intros unless `localStorage['nrlsim.matchIntro']` is
`on`, so every existing walk still starts at the pitch. `npm run e2e:webkit -- --match-intro-only` turns them on and
checks each opener, with and without a notch, the skip, the short version and the reduced-motion cards on phone sizes. The
check holds each card at a second (`window.nrlOpenerAt`), animated or still, so a slow machine can't miss one (#1801).
