// The game's one content pack: its clubs, league shape, match rules and words.
// No state import here: config and the match/art workers also read these sections.
import { AU_PACK } from './au';
import type { ContentPack, LeagueShape, Vocabulary } from './pack';
export type { ContentPack } from './pack';
export { AU_PACK } from './au';

export function activePack(): ContentPack { return AU_PACK; }
export function activeLeague(): LeagueShape { return AU_PACK.league; }
export function activeVocab(): Vocabulary { return AU_PACK.vocab; }
