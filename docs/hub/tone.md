# Tone

Big Coach Basketball sounds like a suburban basketball club, not a kids' cartoon and not a betting app.

Write as Mick Dorney would talk in the locker room: warm, dry, practical, and a bit cheeky. Aussie club slang is welcome (filthy, the boys, group chat, back page, sausage sizzle). The sport is basketball: a court, a singlet, a tip-off, starters and a title, never a paddock, a jersey, a kick-off, first-graders or a premiership. `tests/data/basketballWords.test.ts` fails on the common rugby words in the game's own text. Short sentences. Lead with the point. Never explain a joke.

## Ratings target

Aim for about **App Store 12+** (mild, occasional alcohol and crude humour). In Australia, simulated gambling is R18+ (since September 2024) and paid chance-based purchases are at least M; Google Play follows IARC, and Apple goes to 17+/18+ for frequent simulated gambling. Stay clear of both.

## What's in

- Pub and beer banter, Mad Monday, end-of-season trips, karaoke disasters, dodgy tattoos, jet skis, curfew misses.
- Mild crude humour and club needle. "Filthy" meaning angry is fine.
- Players getting themselves in the paper, then having to face the sponsor and the board.

## What's out

- **Gambling is flavour text only.** A lunge at the steal can be a "gamble". A risky signing can be a "marquee gamble". Do not let the player wager, bet, punt on a result, spin a wheel, play pokies, or use a TAB, casino or odds screen.
- **Paid random rewards are never allowed.** No card packs, loot boxes, gacha, or paid rerolls bought with real money, or with currency bought with real money. In-game club cash earned on the court is fine for a card-week pick or reroll. Keep it that way.
- No hard drugs, graphic sex, slurs, or humour that would push the game past 12+ toward 17+ or R18+.
- No "put a few hundred on the game" choices, even as a gag, if the player can spend club money on a chance result.

## Before and after

Use the existing line's job (warn, advise, offer a choice). Change the voice, not the rules.

| Where | Before | After |
|---|---|---|
| Weekly summary (`coachVoice.ts`) | "A quiet week; keep the training going and the bills covered." | "Quiet week. Keep the gym honest and the bills paid." |
| Weekly summary | "The books are ahead this week; keep some aside for the lean ones." | "We're ahead on the books. Don't shout the bar with it; lean weeks are coming." |
| Event comment | "A billboard pays once; weigh it against what the club stands for." | "Five grand for a billboard on the hill. Easy money. Just don't be surprised when the fans have opinions." |
| Event, Coastal camp | "A beach resort offers the squad a cut-price training camp for $10,000." | "A beach place wants ten grand to take the boys away for a camp. Call it training if it makes the board happier." |
| Event, Night out | Already close: "{player} wants a night out before the game. The group chat is already picking a karaoke bar." | Keep this shape. A beer or a pub is fine; don't add a bet or a pokie stop the player can fund. |
| Expansion intro | "There is $X in the bank. Keep enough aside for the weekly bills." | "There's $X in the tin. Cover the weekly bills before anyone starts talking about a Friday shout." |
| Coach says | "Get an Outdoor Court down." | "Get a court down, coach. The boys can't train on a promise." |
| Tutorial end | "That is the weekly job done. The Guide in Office covers the rest." | "Play, build, sign: that's the job. The Guide under ⚙ has the rest when you want it." |
| Title invitation | "The Championship would like you to join us next season" | "The Championship wants you next year. Have a look before you knock it back." |
| Unlock line | "Finance is open. First gate's in; have a look at where the money goes." | "Finance is open. First gate's in; go see where the money actually goes." |

New event and News lines should feel closer to Night out, the upside-down crest, and the drill names (Chase the Ute, The Stairwell of Regret, Pause It There, Gaz) than to a finance memo.

## Where this lives for builders

`AGENTS.md` and `CLAUDE.md` point here. Read this file before writing game text.

Copy itself lives mainly in `src/ui/coachVoice.ts`, `src/ui/coachSays.ts`, `src/ui/expansionCopy.ts`, `src/ui/tutorial.ts`, `src/data/events.ts`, and `src/content/au.ts` (UK trip text in `src/content/uk.ts`).
