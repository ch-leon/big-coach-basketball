# Balance experiments

Play the basketball match headless over many seeds and count what happens, with the knobs set
however an experiment wants. One match is one seed, and one seed is luck.

- **Knobs**: every tunable number has a name, listed in `docs/specs/basketball-tuning.md`.
  `npm run balance -- --list` prints all of them with their current values.
- **Plans** (`src/match/hoops/balance/*.json`) list scenarios (who plays whom, with which plan)
  and variants (which knobs to change). The runner plays every variant on every scenario.
- **Runs** land in `balance/runs/<date>-<plan>/`, which git ignores.

```bash
npm run balance -- --check --plan src/match/hoops/balance/m4.json   # validate without running
npm run balance -- --plan src/match/hoops/balance/m4.json --jobs 4  # one process per core
npm run balance -- --resume balance/runs/<run>                      # carry on a stopped run
```

`--seeds 200` overrides the plan's seeds. The report is `report.md` in the run's folder, rewritten
after every cell. The measures and the report are in `src/match/hoops/balance/measure.ts`, and the
run loop is `src/match/balance/run.ts`.

The rugby league plans and measures went with the rugby match in Stage 2. They are in the git
history, and their runs are on the `balance-log` branch.
