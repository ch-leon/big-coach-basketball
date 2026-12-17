# Other sports are forks; the shell's rugby league imports are pinned

[Project library](../../README.md) · [Decision Log](README.md)

- **Date.** 16 December 2026
- **Status.** Approved
- **Context.** Leon wants to make games for other sports later (AFL, basketball and cricket were named as examples). The club-management shell, everything in `src/` outside `src/match/`, imports the rugby league match code in `src/match/league/` directly. Nothing stopped those imports spreading, so the cost of replacing the sport was unknown and growing.
- **Decision.** Leon decided this in a planning session. Other sports will be built by forking this repository once the club shell has settled, and replacing the sport. They will not share one repository or package. The fork is a new repository that keeps this one as a git remote, so shell fixes can be cherry-picked across. Until then the only preparation is that the shell's imports of the rugby league code are pinned and may not grow ([#1586](https://github.com/ch-leon/nrl-sim/issues/1586), [ARCHITECTURE §1.3](../../../ARCHITECTURE.md#13-the-sport-boundary)). Players, stats, the save format and the content pack are deliberately not generalised now.
- **Rationale.** A shared repository would restrict each game to what the others can also use. Generalising from one sport guesses the abstraction wrong and slows down shipping this game. Keeping the sport confined means a fork's work starts from a known list, and cherry-picked shell fixes conflict less with sport changes.
- **Evidence.** `tests/qa/sportBoundary.pinned.json`, generated from the source on 16 December 2026: 56 shell files import 26 rugby league modules, 127 file and module pairs in all. `tests/qa/sportBoundary.test.ts` fails on any new pair and on any pinned pair whose import has gone. The list covers direct imports of `src/match/league/` only. On the same date 35 shell files also import the rest of `src/match/` outside `core/` (the view, lab, balance and preview code), 23 files there import `league/`, and those routes are not pinned; a fork replaces that code as well.
- **Superseded records.** None.
