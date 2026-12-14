import { it } from 'vitest';
import { assertEdgeRace, EDGE_RACE_RANGES, measureEdgeRacePart } from './edgeRace';
import { measureEdgeRacePartInProcess } from './edgeRaceProcess';

it('fast backs carrying wide bust a flat line more over all 400 seeds with the edge race on', async ({ onTestFinished }) => {
  // The dedicated CI job overlaps four independent ranges to fit its time
  // limit. Normal Vitest runs do the same work inside their assigned worker.
  const parallel = process.env.NRL_EDGE_RACE_PARALLEL === '1';
  const workers = new AbortController();
  onTestFinished(() => workers.abort());
  const parts = parallel
    ? await Promise.all(EDGE_RACE_RANGES.map(({ seedStart, seeds }) => measureEdgeRacePartInProcess(seedStart, seeds, workers.signal)))
    : EDGE_RACE_RANGES.map(({ seedStart, seeds }) => measureEdgeRacePart(seedStart, seeds));
  const gain = assertEdgeRace(parts);
  console.info(`Edge race (seeds 1–400, both orientations) gained ${gain.toFixed(6)} busts per 14 minutes.`);
}, 720_000);
