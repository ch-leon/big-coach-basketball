# Anthem music plays only at the big moments

[Project library](../../README.md) · [Decision Log](README.md)

## Record properties

- **Systems.** Audio ([BAK-200](../../../specs/BAK-200-audio.md))
- **Status.** Active
- **Source.** Leon in a Claude Code session, 18 Dec 2026 (issue [#977](https://github.com/ch-leon/nrl-sim/issues/977))
- **Context.** The chiptune loops were removed on 7 Dec 2026 and the game had no music. Leon made an original high-energy stadium-rock anthem in Google's Flow Music, in two versions: "Powerplay" (instrumental) and "Big Coach" (with vocals), 2:48 each.
- **Decision.** Cut the anthem into short pieces for the big moments only: the vocal song loops on the title screen, about 15 s of the instrumental hook plays as the teams run out at the coached club's kick-off, the song's last bar replaces the synth sting after a win, and the vocal final chorus plays when the club wins a Grand Final. No music plays under the play itself (the crowd and the commentary carry it) or on the club screens.
- **Date.** 2026-12-18

## Update, 23 Dec 2026: Scrum Call and the match intros

Leon added a second track, "Scrum Call", for the [match intros](../../../specs/match-intros.md). It now plays before kick-off and as the sides run back on for the second half. The anthem's riff moves to finals only. The rule stands: nothing plays under the play itself.

Later that day Leon tried a mock-up and chose to start with the band already in, not on the quiet build ([#1784](https://github.com/ch-leon/nrl-sim/issues/1784)). He also kept all three animated openers, played in turn.

## Update, 23 Dec 2026: the tracks are cleared for the game

Leon decided the three tracks ("Big Coach", "Powerplay" and "Scrum Call") are fine to use in the game, after seeing what Google's terms say and don't say. All three were made in Google's music tool, [Flow Music](https://www.flowmusic.app/) (the files record that they were downloaded from there).

What Google's pages said on 23 Dec 2026:

- **Ownership.** Google doesn't claim ownership of what people generate ([Google Terms](https://policies.google.com/terms), effective 30 Jul 2026, which Flow Music's own terms link leads to). It doesn't promise that the maker holds copyright, or that the output is unique.
- **Commercial use.** We found nothing that forbids it and nothing that expressly allows it. The [pricing page](https://www.flowmusic.app/pricing) lists no difference in rights between the free and paid plans.
- **Responsibility.** Making sure our use complies with the law and other people's rights is on us, not Google (the pricing and how-it-works pages).
- **Credit.** We found no requirement to credit Google.
- **AI origin.** Every track carries an inaudible SynthID watermark ([how it works](https://www.flowmusic.app/how-it-works/lyria)), and the [use policy](https://policies.google.com/terms/generative-ai/use-policy) rules out deceiving people into thinking a person made it. From 5 Jan 2027 the policy bars misrepresenting where generated content came from at all.

This is Leon's call on those terms, not legal advice or written permission from Google. Asking Google for a written yes before release was suggested; he chose to go ahead without it.

## Consequences

- The club screens still need their own track. That is where players spend hours, so it should be a calmer, loopable, mid-tempo instrumental, not this anthem. Leon will make one.
- The cuts come from `scripts/music-cuts.sh`; a cut point moves by changing its numbers there and re-running it on the two masters (which are not in the repo).
- **Licence, decided for the game.** Leon cleared all three tracks on 23 Dec 2026 (the update above). Check the terms again if a new track comes from another tool. Never say a person composed or performed the music.
- His yes was about the game. Videos and ads keep their own rule: ask Leon first, and no paid ads ([video guide](../../../design/big-coach/video.md)).
