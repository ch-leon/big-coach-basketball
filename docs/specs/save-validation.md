# Career validation and recovery (#525)

## Which careers load

Use [`SAVE_VERSION`](../../src/core/state.ts) and the [format constants](../../src/core/saveVersions.ts)
for the current format. [`migrateChecked`](../../src/core/save.ts) requires a
positive integer version. A future version returns `unsupported` before the
nested data is checked. Pre-finance saves through v27 are kept and refused.
From v28 a save can migrate if its data passes the checks for that format.

The player-facing [title](../../src/ui/title.ts) applies a further rule.
[Recognised Classic careers](../../src/core/classicSave.ts) are retired (#819).
The game keeps the original and offers no Continue or conversion to League.
An import cannot install a Classic career. A slot containing only Classic data
can be offered for a new club. If it also contains League data, it stays
occupied. The [fixture library](../../tests/fixtures/saves/README.md) includes
readable Classic examples to test the underlying loader.

## How to recover a copy

On the [title](../../src/ui/title.ts), open the slot’s **⋯** menu. **Export
original** downloads the occupied slot. **Export recovery copy** lists a
numbered option for each preserved copy. From the first **New club** step,
choose **Back** to reach the slots.

Classic careers have a separate archive. Open [Settings](../../src/fx/audio.ts)
and choose **Export** under **Retired Classic saves** when an archive is
present. [Replacement](../../src/core/save.ts) archives the Classic original
before overwriting the slot. Where iPhone archive confirmation is required,
a failed confirmation leaves the original in place.

## Migration paths

Load and import use `migrateState`. First check the source for fields from a
later format. Then follow the appropriate path in [save.ts](../../src/core/save.ts).

- With `competitions.leagueCareer`, the loader handles the first League formats
  separately, including the Open Cup offer for v32. It runs the applicable
  later migrations from v36 onwards and checks the resulting
  [League state](../../src/systems/leagueEntryValidation.ts).
- The general path uses [`validateInput`](../../src/core/saveValidation.ts),
  follows the explicit `from` and `to` in `MIGRATIONS` and calls `validateCurrent`.
  The recorded step from v51 goes straight to v53. No v52 was released.

A [parked match](../../src/systems/liveMatchRecord.ts) has its own replay and
engine checks. A readable career alone cannot establish that a match will
resume at the saved tick. See [held weeks and match recovery](../ARCHITECTURE.md#held-weeks-and-match-recovery).

Version 64 can include a [taught skill](club-mini-missions.md#pass-it-on).
Every offer, run and result requires the teacher’s skill level and the
$3,000 price. The loader checks both players’ ages in the lesson season,
using a retired player’s last recorded age and season. The mentor must still
have at least the signed skill level. Each payment must be a possible weekly
training award, allowing Workhorse to change between sessions. Once the
result leaves the log, the lesson still needs a skilled teacher, a suitable
pupil with the trait and a total that two sessions could have cost.

A first use must belong to the pupil in a later week, after kick-off and
within the simulation’s tick limit. The clock can stop during dead time,
and only eligible games can extend into golden point. Both match acceptance
and loading check the play’s fields, elapsed time and club histories. Where
the regular team sheet survives, the pupil and any offload receiver must
be starters or bench players. The latest two seasons retain the opponent’s
fixture for checking a defender. Older records keep the season and fixture
identity even after the draw leaves the save.
A malformed play leaves the match result intact without awarding credit.
League reconstructs earlier plays from the week-start save and parked
match inputs on resume. Saved Card Week teams cannot carry lesson claims.

[Two weeks on the stairs](club-mini-missions.md#two-weeks-on-the-stairs)
requires the signed Stamina value, ceiling, two recent starts and the $8,000
fee. A completed run has one permanent record of the player, award week,
original bar and Workhorse level. The first later training report must match
the weekly XP calculation. Rival development can lower even a young
player’s Stamina, so only compare today’s bar with the award while his
spell at the club remains unbroken and he is under 31.

## Outcomes

| Outcome | Handling |
| --- | --- |
| `valid` | The migration returned current state with no repairs. A compatible default can still have been applied. Inspection grants no permission to overwrite the slot. |
| `repaired` | The migration returned state and structured `SaveRepair[]`. Preserve the original before installing the repair for play. |
| `unrecoverable` | The source fails the checks or predates the supported range. Leave the slot and match in place. Recovery exports can read the original bytes. A failed import cannot replace an occupied slot. |
| `unsupported` | Keep the original. For a future version the player sees an explanation that the game needs updating. League validation can also report an unsupported shape. |

## Lineup repairs in general validation

Each repair records the field, problem, action, rationale and notification.
The [general validator](../../src/core/saveValidation.ts) distinguishes absent
properties from `null` and deliberately empty selections. It rejects a value
of the wrong type and does not clamp numbers.

| Field/problem | Permitted repair | Rationale | Notification |
| --- | --- | --- | --- |
| `lineup.starters` absent | Start with nine empty selections, then use `resolveLineup` against the existing squad, keeping valid bench/rotation/tactics/leadership/plays. | Missing selection has no coach intent to preserve; the existing rules choose replacements deterministically. | Career lineup repaired. The original save has been kept in recovery. |
| `lineup.bench` absent | Start with an empty bench and use `resolveLineup`, keeping existing starter intent. | The existing rules top up from eligible existing players. | Same concise repair warning. |
| `lineup.kicker` absent | Clear to `null`. | Match sheets already use the default kicker for an absent selection. | Same concise repair warning. |
| `lineup.captain` absent | Clear to `null`. | Match sheets already use the default captain for an absent selection. | Same concise repair warning. |
| Duplicate player selections across starters/bench | Use `resolveLineup`: retain the first selection and resolve remaining places. | One player cannot occupy two places; the existing rules provide deterministic replacements. | Same concise repair warning. |

Other repairs have specific conditions. Earlier v38 Card Week saves can
repeat a recruit in `cardWeek.cardPlayers`. The League path keeps one marker
per ID. A [closed-season trip](../../src/systems/leagueTripRepair.ts) can
reconcile a one-point change to board patience only with the recorded
incident and a successful League recheck. After either migration path,
[grounds placement](../../src/core/groundsMigration.ts) can assign fixed plots
and return the recorded investment in duplicate buildings.

## References and numbers in general validation

Players, stats and their optional flags/tallies are checked in the squad,
free-agent pool and every present rival roster. IDs are unique across those
rosters. Current rivals must have a roster; the player club's league entry need
not have one. Empty/short squads remain possible (forfeit rules still own them).
Player identity, wages, contracts and rosters are never inferred from ratings.
Stats are speed, strength, stamina, handling, kicking and footyIQ. A current
player carrying `skill` or missing either new stat is refused. Stats and morale
are 1–100; fractional training stats and injury recovery are
valid, injury risk includes zero, ages include academy players and are not
restricted to the generator's starting band. Contract weeks and bans are whole,
nonnegative counts. Money and finance movements may be negative; non-finite
values are refused. No economy, RNG, tuning or match code changes.

Finance rows require their positive whole season and every ledger line, including
signed finite amounts. Every present value, including extra ledger keys, must
also be finite because totals consume all lines. A missing ledger value,
including `overhead`, fails validation. The old v16→v17 rule that filled in zero
is outside the supported range.

Active modifiers require their id, card id, label, trigger,
positive whole weeks left, effect array, and correctly typed optional frozen
subject fields. Each persisted `ImmediateEffect` payload is checked by kind,
including numeric amounts, wage fractions, trait catalogue membership, flag ids,
and suspension weeks/ranges/sources. Nested chance/modifier declarations are not
persisted immediate effects. Trait membership uses the explicit catalogue IDs,
so inherited object names such as `toString` cannot pass as traits.

Facility definitions/unlock references must exist in the catalogue; instance IDs
must be unique, levels 1–3, origins whole and footprints within the grid, without
overlap or duplicate unique buildings. Unknown definitions cannot be guessed or
deleted. Positions, traits/levels, tactics, rotation, plays and pack IDs use their
catalogues. Fixtures and ladder rows reference actual saved clubs; no outcomes
are fabricated. AU and UK season bounds follow the save's pack (absent = AU),
including legitimate trial rounds -1/0, without selecting a pack or loading the
lazy UK chunk. Boot still prepares content before `loadState`.

A departed-player lineup ID is **valid saved coach intent**, not proof of a
corrupt roster: departure/retirement can leave it behind, and matchday's existing
`resolveLineup` owns its resolution. Injured/banned selections and deliberate
null/empty selections also remain byte-for-byte unchanged. Event subjects may
refer to departed players because their frozen narrative/name survives departure.
This is why validation does not reject or rewrite every missing reference.

## Historical rules and persistence

### Inspection, ownership and replacement

`loadSlot`, slot previews, captures and import preflight classify the source
without authorising future writes. A preview can report a repair. Where
writes are allowed, the loader also keeps the exact original in recovery.
On a browser with Web Locks the title can preview a repair without owning
the slot. Continue reads the bytes again with `loadCareer` under the
[writer session](../../src/core/storage/writerSession.ts). A successful
non-Classic load authorises those exact bytes. If a required recovery copy
cannot be verified, the game cannot install the repair.

- New club and Continue request exclusive access to the chosen slot in the
  current origin and save namespace. If another tab owns it, the second tab
  stays on the title with a retry message. Other slots remain available.
  Short operations such as deletion use `withSlotWriter` and hold ownership
  through any native confirmation.
- The exact-byte check also runs on browsers without Web Locks. Those
  browsers have no exclusive cross-tab session. If an occupied slot changes
  or disappears, an ordinary save cannot replace it or recreate it. Each
  successful write approves its own bytes. After a local delete a new career
  or deliberate replacement must succeed before ordinary saving can resume.
- Replacement checks the destination captured for that operation. Before
  replacing a migrated or repaired career, keep its original. When importing
  a historical or repaired file, keep the full incoming file, including any
  match envelope, and the occupied destination. Failed preflight grants no
  write permission.
- When hidden, the game asks the match to save progress before attempting
  the career checkpoint. A held week stays protected. A trusted `pagehide`
  flushes metadata and releases the writer. A page restored from the browser
  cache after release reloads before it can continue.

### Historical decisions

The v24 decision (#536, 10 November 2026) required a new career. There was
no v23→v24 migration. The later finance cutoff now governs the oldest
supported format. Earlier migration code records the history of those
formats.

### Potential defaults introduced in v24 (#538)

The v24 rule supported a player with no `ceilings` field in the squad,
free-agent pool (including juniors) or a rival roster. Validation copies
that player and fills only the four shown stat keys.
It uses the saved age/current stats as the creation snapshot: ages <=21 get
18–30 points of headroom, 22–27 get 10–20, 28–30 get 4–12, and 31+ get 0–4.
Each gap is the band's minimum plus unsigned FNV-1a(`id:stat`) modulo the
inclusive band width. Each ceiling is current stat + gap, capped at 100.
Fractional saved stats are preserved. No career or match RNG is consumed.

This compatible default carries no repair warning. Applying it alone leaves
the source, version, RNG seed, selections and current stats unchanged. Ordinary saving persists the defaults. Present ceilings must
contain all four shown keys, with finite numbers in 1–100; malformed present
fields are rejected. Existing ceilings are never recalculated, including after
ageing or if legacy training or rival growth exceeded them.
