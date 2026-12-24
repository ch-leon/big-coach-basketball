# Sound effects are CC0 recordings

[Project library](../../README.md) · [Decision Log](README.md)

## Record properties

- **Systems.** Audio ([BAK-200](../../../specs/BAK-200-audio.md))
- **Status.** Active; Leon has listened and is happy, with the catch of a kick redone after his first listen
- **Source.** Leon in a Claude Code session, 23 Dec 2026 (issue [#635](https://github.com/ch-leon/nrl-sim/issues/635))
- **Context.** Every sound effect was generated in code from oscillators and noise. Leon's verdict: they sound awful, use open-source recordings instead.
- **Decision.** Replace all of them with real recordings, and remove the synthesis code. Only CC0 sources, so a paid game owes no credits screen and has no share-alike terms to meet. Synthesised packs are out even when free, and so are crowd recordings whose page does not say where they were made.
- **Date.** 2026-12-23

## Consequences

- The "no binary assets" rule for audio, already bent for the anthem and the commentary, no longer applies. Art is still generated in code.
- Every file is listed with its source in [audio credits](../../../audio-credits.md) and cut by `scripts/sfx-cuts.sh`; a unit test fails if one is missing from either.
- The download grows by about 820 KB, stored for offline play.
