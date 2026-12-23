# Club decisions

**11 December 2026. Implemented.** Leon's whistle-card playtest prompted a pass through the deck for two defensible choices, accurate costs and outcomes that carry the setup into News. The review replaced the apparent wage rise with a cash bonus, gave training offers a development reward and tied fallout to the player, fixture or sponsor involved. These rules supersede the imported card descriptions for current play. [Original event records](../project/records/random-events/README.md) · [PR #1221](https://github.com/ch-leon/nrl-sim/pull/1221)

## When offers appear

- The weekly draw uses its own saved random stream. Eligibility, subject availability, relative weight, cooldown and the pending-card limit control the draw. A card drawn this season or last waits while a card the coach hasn't seen lately can be drawn (`EVENTS.FRESH_SEASONS`, #1646), so the same story and copy don't come back a season later about someone else; when every eligible card is that recent, the draw takes from all of them, so the weekly draw rate is unchanged. A card that recent is also not the natural draw a mini-mission invitation can ride on, so its invitation then comes only through the mission's own preference. The season-end trip is offered when the new season opens and takes its default on that week's advance if unanswered. [Draw and deadlines](../../src/systems/events.ts)
- Review opens pending cards from the grounds or News. Play Week names the defaults before an advance that would take them. The storm offer ends at the earlier of its normal deadline and the named fixture's kickoff. The open-gates default can resolve before the match. A completed or replaced fixture invalidates the refund. Older offers without a fixture ID use the saved slot. The refund closes the crowd for that fixture and the venue payment follows its fixed quote. [Decision UI](../../src/ui/decisions.ts) · [Gate calculation](../../src/systems/economy.ts)
- Sponsor follow-ups are offered only for a specific breakfast-radio or trip incident when an active signed partner has a sign space. A pending call saves the partner and incident, allows an answer that interval or the next, and lapses if the partner becomes inactive or the season ends. Karaoke's clip is part of its own News. Older clip cards and sponsor calls without a saved incident drop from the queue, and old flags cannot draw a follow-up. [Resolution and save compatibility](../../src/systems/events.ts)

In standard League, [Give me three games](club-mini-missions.md#give-me-three-games) can add an invitation to **A word in the sheds** after two bench selections. The young reserve asks for starts even if his morale is high. Both ordinary answers and the default still apply to that player and close the invitation. Accepting the mission gives up the ordinary reply. [#1358](https://github.com/ch-leon/nrl-sim/issues/1358)

**The old head offers a hand** can also offer [Pass it on](club-mini-missions.md#pass-it-on) in standard League. Switching mentors changes the player named in the ordinary replies too. For $3,000 the veteran teaches one pupil a first-level skill over two training weeks. Choosing the lesson gives up the extras and team talk. The preview shows the pupil’s lost weekly XP. [#1359](https://github.com/ch-leon/nrl-sim/issues/1359)

**A rival wants out** can offer [Make me a prop](club-mini-missions.md#make-me-a-prop) for an affordable lock or second-row forward. **Bring him over** signs him on his existing agreement without the commitment. **Leave him there** remains the default. The mission adds a choice of teacher and checks the current shortlist, fee and cap again before signing. If the mission price changes, the coach sees a fresh quote. [#1360](https://github.com/ch-leon/nrl-sim/issues/1360)

**Curfew went missing** can offer [Earn the jumper back](club-mini-missions.md#earn-the-jumper-back) in standard League. Take the existing stand-down once, then work the youngster back into the side. The coach earns a choice of traits. Both ordinary replies still close the invitation. **Talk it through** remains the default. [#1361](https://github.com/ch-leon/nrl-sim/issues/1361)

**A week with the fitness guru** can offer [Two weeks on the stairs](club-mini-missions.md#two-weeks-on-the-stairs) to a young regular starter in standard League. Both paid paths buy one Workhorse level for $8,000. On the longer path, two bench selections in three available games earn at least Workhorse II and up to six Stamina. **Save the cash** remains the default. [#1362](https://github.com/ch-leon/nrl-sim/issues/1362)

## What a choice commits

- Cash, season books and the answer commit together. An unavailable paid choice leaves the other answer open. The fitness guru requires a fit eligible player below Workhorse III. The rival transfer shows the fee, lineup fit, annual salary, expiry and any queued renewal and rechecks the actual transfer terms when selected. The trip's price badge says “No upfront cost” and its incident line shows the possible bill. [Choice checks](../../src/systems/events.ts) · [Player transfers](../../src/systems/playerTransfers.ts)
- Camp and mentoring XP is base XP per eligible fit, unreserved first-grader. Age and traits affect the award. Points are banked or spent according to the career's training settings. [Training awards](../../src/systems/assignmentTraining.ts)
- Morale and supporter changes below are nominal before caps. Squad morale includes the subject unless the row names the rest of the squad separately. The Welfare Manager halves listed incident risks and a League ban counts down on fixture weeks. [Effect definitions](../../src/data/events.ts) · [Suspensions](../../src/systems/suspension.ts)

## Current deck

Standard League careers use bookable outreach and named sponsor deals in place of the five draws marked **Card Week**. A pending copy in a save can still be answered. Both regional packs use these effects. Australia sends the squad to Bali and the UK sends it to the coast. [AU trip](../../src/content/au.ts) · [UK trip](../../src/content/uk.ts)

| Card and save ID | Default | Other choice |
| --- | --- | --- |
| Car yard on the hill · `billboardSponsor` · **Card Week** | Take the $5k. +$5,000 and −30 supporters. | Keep the view. +90 supporters. |
| The star wants a bonus · `starPayRise` | Hold firm. −7 player morale. | Pay the bonus. −$3,000 and +15 player morale. The existing deal continues. |
| Cameras in the sheds · `tvFeature` | Keep the doors shut. | Let the crew in. At the next match a win adds 120 supporters, a loss costs 30 and a draw leaves the count unchanged. |
| Put the snags on · `fanDay` · **Card Week** | Sign jumpers at the gate. +2 squad morale and +30 supporters. | Fire up the barbecue. −$5,000, +6 squad morale and +120 supporters. |
| A night for the hospital · `charityGala` | Send a signed jumper. +4 squad morale and +30 supporters. | Send him along. +5 player morale and +90 supporters. |
| A long way from home · `homesick` | Set up a regular call. +6 player morale. | Book the flights. −$2,000 and +15 player morale. |
| The old head offers a hand · `veteranMentor` | Give him the team talk. +4 squad morale. | Back the extras. −$3,000, +20 base XP for each eligible player aged 21 or younger, and +5 morale for the mentor. |
| Pre-season by the beach · `preseasonCamp` | Train on our paddock. +8 base XP for eligible players and +3 squad morale. | Book the beach camp. −$7,000, +20 base XP for eligible players and +6 squad morale. |
| A spray before breakfast · `radioGaffe` | Player reads the apology. −4 player morale and +30 supporters. | Coach takes the mic. +8 player morale and −30 supporters, with a possible call from a signed sponsor. |
| Jumpers for sale · `merchDeal` | Bank $7k now. +$7,000 up front. | Take $900 a week. Twelve payments total $10,800 and pass the lump sum on the eighth payment. |
| The storm got in · `stormDamage` | Throw a tarp over it. −3 squad morale. | Put a roof on it. −$6,000, +5 squad morale and +60 supporters. |
| Juniors on the paddock · `councilClinics` · **Card Week** | Keep the day off. +4 squad morale. | Coach the kids. +$3,000, −3 squad morale and +30 supporters. |
| A week with the fitness guru · `specialistCoach` | Save the cash. | Book the coach. −$8,000 for one level of Workhorse. The choice shows the player's current and resulting level and the XP boost. |
| Pizza on the shorts · `shortsSponsor` · **Card Week** | Keep the shorts plain. +60 supporters. | Wear the logo. +$2,000 per win across the next four fixture weeks, up to $8,000. |
| A word in the sheds · `unhappyTalk` | Ask a senior to check in. +5 player morale. | Hear him out yourself. +12 for the player and −3 for the rest of the squad. |
| A feed by the gate · `foodTruck` · **Card Week** | Give it a spot. +$250 a week for eight weeks, $2,000 total. | Back the canteen. +2 squad morale and +60 supporters. |
| A rival wants out · `rivalUnsettled` | Leave him there. | Bring him over. Pay the quoted fee and take over his signed agreement, including any queued renewal. |
| Karaoke before kickoff · `nightOut` | Sing in the sheds. +8 for the player and +2 for the rest of the squad. | Keep the early booking. +6 squad morale and +60 supporters. A 15% curfew risk brings a one-fixture ban for the named player. The borrowed hat gets a News line when he makes curfew. |
| A fight over the tongs · `pressSpray` | Send him a snag. +60 supporters. | Go on the radio. +7 squad morale and a 20% risk of losing one board patience. |
| The sponsor's on the phone · `sponsorJitters` | Ring them back. +30 supporters. | Host the juniors. −$2,000 and +90 supporters. Follows the coach's breakfast-radio apology. |
| Bring your gumboots · `matchDayStorm` | Open the gates. −3 squad morale and +30 supporters. | Chip in for refunds. −$4,000, +2 squad morale and +90 supporters. The named fixture is played behind closed gates. |
| The bin was offside · `captainFuming` | Keep it in the sheds. +10 player morale. | Film the replay. +7 squad morale and +90 supporters, with a 15% risk of a one-fixture ban for the named player. |
| The club cap went boating · `jetSki` | Keep it personal. +6 player morale and +30 supporters. | Share it on the club feed. +90 supporters and −4 player morale. |
| Curfew went missing · `missedCurfew` | Talk it through. +8 player morale. | Stand him down. A one-fixture ban and −5 morale for the player, +5 for the rest of the squad, and +60 supporters. A worn-in Quiet Mouthguard prevents the ban. |
| Crest the wrong way up · `dodgyTattoo` | Keep the ink. −3 for the player and +4 for the rest of the squad. | Fix the ink. −$1,200 and +8 player morale. |
| Bali with the boys / Weekend with the lads · `baliTrip` | Have a club send-off. +3 squad morale. | Give them the trip. +8 squad morale and a 20% risk of missed transport home. An incident can cost −$2,500, −60 supporters and a one-fixture ban, and can prompt a sponsor call. |
| The sponsor got the video · `baliHangover` | Front up in person. +30 supporters. | Put on an open session. −$3,000, +90 supporters and +2 squad morale. Follows the trip's missed-transport incident. |

The deck and Mick's reactions are authored in the game data. The regression tests cover fees and live quotes, precise fixture closure, saved stories, clean and incident outcomes, and unavailable or retired offers. [Deck](../../src/data/events.ts) · [Mick's lines](../../src/ui/coachVoice.ts) · [Resolver tests](../../tests/systems/events.test.ts) · [Incident tests](../../tests/systems/wildcards.test.ts) · [Choice UI tests](../../tests/ui/decisions.test.ts)
