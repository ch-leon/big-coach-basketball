import { measureEdgeRacePart } from './edgeRace';

const seedStart = Number(process.argv[2]);
const seeds = Number(process.argv[3]);
if (!process.send || !Number.isSafeInteger(seedStart) || seedStart < 1 || !Number.isSafeInteger(seeds) || seeds < 1) {
  throw new Error('edge race worker requires IPC, a starting seed and a seed count');
}
const part = measureEdgeRacePart(seedStart, seeds);
await new Promise<void>((resolve, reject) => {
  process.send!(part, (error) => error ? reject(error) : resolve());
});
