import { it, vi } from 'vitest';
import { appendFileSync } from 'node:fs';
import * as saveValidation from '../src/core/saveValidation';
import { leagueCareer, playSlot } from './helpers/clubLoopCareer';
import { installCupTestHooks } from './helpers/openCupCareer';
installCupTestHooks();
it('x', async () => {
  await leagueCareer(43); for (let i=0;i<5;i++) playSlot();
  const real = saveValidation.validateInput;
  vi.spyOn(saveValidation,'validateInput').mockImplementation((...a: Parameters<typeof real>) => { appendFileSync(process.env.OUT!, new Error().stack!.split('\n').filter(l=>/src\//.test(l)).slice(0,6).map(l=>l.replace(/.*at (\S+) .*src\/(.*)\)/,'$1@$2')).join(' < ')+'\n'); return real(...a); });
  playSlot();
});
