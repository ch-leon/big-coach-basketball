# Anthem music plays only at the big moments

[Project library](../../README.md) · [Decision Log](README.md)

## Record properties

- **Systems.** Audio ([BAK-200](../../../specs/BAK-200-audio.md))
- **Status.** Active
- **Source.** Leon in a Claude Code session, 18 Dec 2026 (issue [#977](https://github.com/ch-leon/nrl-sim/issues/977))
- **Context.** The chiptune loops were removed on 7 Dec 2026 and the game had no music. Leon made an original high-energy stadium-rock anthem in Gemini music, in two versions: "Powerplay" (instrumental) and "Big Coach" (with vocals), 2:48 each.
- **Decision.** Cut the anthem into short pieces for the big moments only: the vocal song loops on the title screen, about 15 s of the instrumental hook plays as the teams run out at the coached club's kick-off, the song's last bar replaces the synth sting after a win, and the vocal final chorus plays when the club wins a Grand Final. No music plays under the play itself (the crowd and the commentary carry it) or on the club screens.
- **Date.** 2026-12-18

## Update, 23 Dec 2026: Scrum Call and the match intros

Leon added a second track, "Scrum Call", for the [match intros](../../../specs/match-intros.md). It now plays before kick-off and as the sides run back on for the second half. The anthem's riff moves to finals only. The rule stands: nothing plays under the play itself.

Later that day Leon tried a mock-up and chose to start with the band already in, not on the quiet build ([#1784](https://github.com/ch-leon/nrl-sim/issues/1784)). He also kept all three animated openers, played in turn.

## Consequences

- The club screens still need their own track. That is where players spend hours, so it should be a calmer, loopable, mid-tempo instrumental, not this anthem. Leon will make one.
- The cuts come from `scripts/music-cuts.sh`; a cut point moves by changing its numbers there and re-running it on the two masters (which are not in the repo).
- **Licence, open.** The anthem tracks were generated with Google's Gemini music tool. Before an app-store release, confirm Google's terms allow commercial use of the output in a paid game, and record the answer here. Confirm where "Scrum Call" was made and its terms too.
