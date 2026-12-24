# Big Coach brand: wordmark A, and video-first social

[Project library](../../README.md) · [Decision Log](README.md)

## Record properties

- **Systems.** Brand and marketing ([brand book](../../../design/big-coach/README.md))
- **Status.** Active
- **Source.** Leon in a Claude (Cowork) session, 19–20 Dec 2026
- **Context.** The game became Big Coach: Rugby League, the first Big Coach game, made by the studio Straight Cooked. The SuperCOOKED brand book was converted to Big Coach, keeping its colours and type, and two wordmarks were drawn: A (type) and B (pixel).
- **Decision.**
  1. The logo is the app icon plus **wordmark A**, the type wordmark (Archivo Black, BIG white, COACH orange, the sport line in Oswald). The pixel wordmark is retired.
  2. The game has **two player cards**: the pitch card for your own side and the tier card for anyone you can sign, pick or collect.
  3. **Social is video first.** Every post is a video made from real game footage; the four post templates (Announcement, What's new, Match moment, Dev log) are its cover and end card. Formats are 9:16 (1080×1920) and 4:5 (1080×1350), on the game's own accounts, signed "A Straight Cooked game".
- **Date.** 2026-12-20

## Consequences

- The brand book, tokens, CSS, component guidelines, wordmark SVGs and the social and video guides live in `docs/design/big-coach/`. Their visual version is the Big Coach design system on claude.ai; keep the two in step.
- The title screen's parent line becomes "A STRAIGHT COOKED GAME" (`parentBrand` in `src/brand.ts`), in its own PR.
- The brand's pictures (family icons, game captures for social) live in `docs/design/big-coach/assets/`, an agreed exception to the no-screenshots rule in `CLAUDE.md`.
- Leon clears each use of the anthem in a video. He cleared it for the game on 23 Dec 2026, not yet for videos or ads ([Anthem music plays only at the big moments](anthem-music-plays-only-at-the-big-moments.md)).
