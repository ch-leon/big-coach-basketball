// For 100m clips whose exact ticks depend on the revision 33 odds.
import './onField100';
import { afterAll } from 'vitest';
import { revision33Odds } from './revision33';

// Some suites build their seed clips while collecting the tests.
afterAll(revision33Odds());
