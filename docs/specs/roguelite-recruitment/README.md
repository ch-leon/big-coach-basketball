# Roguelite only · Give the coach a reason to want the next card

**12 December 2026 · [Tracker #1271](https://github.com/ch-leon/nrl-sim/issues/1271) · Proposal**

The first step is a human playtest. The remaining specs describe possible follow-ups. No game behaviour changes with these documents.

**Done when** the paired test has a recorded outcome, each follow-up has a decision, and every adopted change has separate evidence for eligible and excluded careers.

**Scope decision.** All new behaviour belongs exclusively to Roguelite. The existing [League setup](https://github.com/ch-leon/nrl-sim/blob/f30a1b36ddf1955ed8189c30ce119a9ff893078f/src/systems/leagueCareerSetup.ts) gives Roguelite and ordinary Card Week a card system. Only Roguelite has the saved `GameState.roguelite` record. Using the shared card flag would put this work into the wrong game.

## First question

Before the pack opens, tell a Silver City coach that Finn Marlow could miss the Broken Hill derby. Does that change what the coach hopes to draw, pays for and ultimately fields?

Both squads get all eight cards. Neither pack has a halfback. In the thin squad, signing an $8,000 hooker can free a teammate to cover Finn. A natural halfback is already available in the other squad. Both can afford every recruit. The [playtest protocol](../../plans/2026-12-12-silver-city-derby.md) separates this verified lineup effect from the open question of what a coach values.

## Work in order

| Phase | Specification | When to use it |
| --- | --- | --- |
| 1 | [Test whether a derby warning changes opening decisions](../../plans/2026-12-12-silver-city-derby.md) | Start here, using the existing build. |
| 1 | [Flag Finn’s camp clash before the Silver City pack opens](derby-warning.md) | If early notice changes decisions. |
| 2 | [Preview how a signing changes Silver City’s derby cover](cover-preview.md) | If coaches overlook how signing someone else frees cover. |
| 2 | [Show who actually started at halfback in the Silver City derby](derby-recap.md) | If coaches cannot see who actually played. |
| 3 | [Test whether a winger changes the halfback a coach signs](partnerships.md) | Try an existing partnership in two comparable sides. |
| 4 | [Try one targeted scout redraw in the first five League matches](targeted-scouting.md) | If coaches can identify a target but have little control over pursuing it. |
| 5 | [Track a 5–0 start without ending the career](perfect-start.md) | Try a short goal independently of scouting. |
| 6 | [Remember a familiar recruit from a previous Roguelite career](player-memories.md) | If recognition would help coaches value a returning recruit. |
| 6 | [Compare the same weekly Roguelite opening with friends](weekly-challenge.md) | After the five-game record is reliable. |

If the two groups adapt equally well, keep the existing opening. If affordable signings or the permanent card overwhelm the choice, test a weekly offer with one keep left. Keep the founding economy intact. See [the original camp branch](https://github.com/ch-leon/nrl-sim/issues/941) and [the existing partnerships](https://github.com/ch-leon/nrl-sim/pull/957).

## Mode boundary for every issue

1. During setup only an explicit Roguelite selection can reveal Roguelite options. Switching off that selection clears any pending trial choice. A global Labs setting, a club name, a seed, a profile unlock or `isCardWeekCareer` alone never enables these features.
2. Once a career exists, check its validated `state.roguelite` at display, action, persistence and profile boundaries. Resolve the current save again on submit. Never add the record to a legacy save to enable this work. Resuming a valid Roguelite save keeps its identity even if Labs has since been turned off.
3. For Silver City, additionally require [`derbyBranch(state)`](https://github.com/ch-leon/nrl-sim/blob/f30a1b36ddf1955ed8189c30ce119a9ff893078f/src/data/mickDerby.ts) and a `thin` or `ready` preset. Use the saved participant and fixture identities. Only the announcement and preview require a pending decision. Keep the report available for a settled decision with evidence.
4. Keep the existing match engine, standard draws, other modes’ partnerships and general sponsorship rules intact. Any trial data belongs to the eligible career or an explicitly isolated Roguelite profile. A shared component needs an explicit eligible caller. A hidden control alone is insufficient.

## Acceptance matrix

| Career or state | Expected result |
| --- | --- |
| Silver City thin and ready, season one | Only the three derby features can apply, each at its own step. No forecast after the choice closes. |
| Silver City later seasons | No new camp offer, projection or repeated result. |
| Ordinary Local or Academy Roguelite | No Silver City changes. Each later spec states its own eligible starts. |
| Standard Card Week with `cardWeek` set and no `roguelite` | Existing behaviour only, including current rerolls and pairings. |
| Management, Classic or any old save missing `roguelite` | No new content, actions, state, unlocks or profile access. |
| Switch from an eligible slot to an excluded one and back | No stale content, event callbacks, queued actions or profile writes in the other slot. |
| Weekly challenge, if built | Explicit opt-in inside Roguelite only. No personal progression, memory or collection effects. |

For each implementation, test a fresh and reloaded eligible save, both Card Week and non-card controls, an older save and a slot switch. Try a stale action directly. Verify no new UI, state, profile keys, cash changes or random draws outside scope. Compare deterministic outcomes for the same inputs. Check the phone journey and record the evidence on the corresponding issue or PR. No bulk implementation PR.

## Decisions still open

The warning, preview and recap depend on what players can explain. Later experiments can be dropped independently. The proposed scouting allowance, weekly schedule, comparison rules and memory retention need playtest evidence before rollout. This work does not split the repository, change the existing Club Stories effort or alter any other game mode.
