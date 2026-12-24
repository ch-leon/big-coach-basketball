# Save corpus

Real League saves the tests load, in the current format. `scripts/save-fixtures.ts`
plays one normal career (seed 573, nothing bought) with the simulated coach and writes
the save at each point:

| File | Point |
| --- | --- |
| `league-career/initial-choice.json` | A new career, before the first league is chosen |
| `league-career/active.json` | The first week of the first season |
| `league-career/week-4.json` to `week-7.json` | The start of those weeks |
| `league-career/week-13.json`, `week-19.json` | Late season, and the last week of the calendar |
| `league-career/next-season-choice.json` | The season is over and the next league has not been chosen |

```bash
npx vite-node scripts/save-fixtures.ts
```

`tests/qa/corpus.test.ts` checks that each one loads unchanged and with no repairs.
Basketball saves start at version 1, so there are no older formats to keep. When
`SAVE_VERSION` moves, keep the old files, add the migration, and add new captures beside them.
