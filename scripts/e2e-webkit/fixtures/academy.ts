// Stage a qualifying career at its final interval, leaving the real UI to close it.
import { readFileSync, writeFileSync } from 'node:fs';
import { migrateState } from '../../../src/core/save';
import { academySeasonFixture } from '../../../tests/helpers/academyCareer';

const [source, destination] = process.argv.slice(2);
if (!source || !destination) throw new Error('Supply source and destination save paths.');
const raw: unknown = JSON.parse(readFileSync(source, 'utf8'));
const pack = (raw as { pack?: string }).pack === 'uk' ? 'uk' : 'au';
const saved = migrateState(raw);
if (!saved.ok) throw new Error(saved.message);
const fixture = academySeasonFixture(saved.state, true, 6, true);
const result = migrateState(fixture);
if (!result.ok) throw new Error(result.message);
writeFileSync(destination, JSON.stringify(fixture));
