// src/ui/guide/match.ts — the Guide's page on how a match works. The numbers are the match's own.
import { HOOPS } from '../../match/hoops/knobs';
import { clubMatchRules } from '../../match/club/rules';
import type { GuidePage } from './pages';

const rules = clubMatchRules();

export const MATCH_PAGE: GuidePage = {
  id: 'match',
  short: 'The match',
  title: 'How a match works',
  sections: [
    {
      text: `Five a side and five on the bench, over ${rules.quarters} quarters of ${rules.quarterSeconds / 60} minutes. Level at the end? You play ${rules.overtimeSeconds / 60} more, and again if you have to. Somebody always wins.`,
    },
    {
      heading: 'Scoring',
      bullets: [
        'A basket is worth 2, or 3 from behind the arc. A free throw is worth 1.',
        `A side has ${HOOPS.clock.shot} seconds to get a shot off.`,
        'A clean look goes in more often than a guarded one, and a man with tired legs misses more of both.',
      ],
    },
    {
      heading: 'Fouls',
      bullets: [
        `Foul a shooter and he goes to the line. A side's defensive fouls add up over a half, and from number ${HOOPS.foul.bonusAt} on every one puts the other mob on the line.`,
        `${HOOPS.foul.out} fouls and a player is out for the rest of the match. Someone in foul trouble gets a sit-down first, if the bench can cover it.`,
      ],
    },
    {
      heading: 'Legs and the bench',
      bullets: [
        'Running, pressing and playing fast all cost legs. The bars beside the court show who is running on fumes.',
        'Your Rotation, on Matchday ▸ Game plan, says how much the bench plays. Tight rides the starters. Deep gives all ten a proper run.',
      ],
    },
    {
      heading: 'The five positions',
      bullets: [
        'Point guard (PG): has the ball most, and does plenty of the scoring.',
        'Shooting guard (SG): shoots from outside.',
        'Small forward (SF): a bit of everything.',
        'Power forward (PF): size and strength near the ring.',
        'Centre (C): the big unit. Rebounds, blocks and dunks.',
        'Height helps with rebounds, blocks and shooting over people. It is set when a player is made, so nobody trains his way to being taller.',
      ],
    },
  ],
};
