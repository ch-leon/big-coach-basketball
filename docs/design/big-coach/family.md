# The Big Coach family

Straight Cooked makes the Big Coach games. Each is the same club-manager core with a different sport; Basketball is the first fork. A player who knows one should recognise the next at thumbnail size.

## Brand architecture

- **Straight Cooked**: the studio. Appears only in the parent line ("A STRAIGHT COOKED GAME"), the store's developer name, the site and legal copy.
- **Big Coach**: the family name. The wordmark BIG COACH is identical in every game.
- **Big Coach: <Sport>**: each game. Rugby League, Soccer, Hockey, Basketball.

## Naming

- Write the full name with a colon: "Big Coach: Basketball". Use it in store titles and the first mention; "Big Coach" after that.
- The sport line in the logo is the sport only, in caps: RUGBY LEAGUE, SOCCER, HOCKEY, BASKETBALL.
- Each game keeps its own app id. Rugby League's is `au.straightcooked.bigrugbycoach`; follow the same shape for the others (`au.straightcooked.big<sport>coach`). An id can never change once a game ships.
- The disclaimer names that sport's league: "Not affiliated with or endorsed by the <league>, its clubs or players."

## What every game shares

- The wordmark BIG COACH, its colours and its clearspace.
- The whole palette in `tokens.json`: `ink`, `navy`, `panel`, `raised`, `accent`, `pos`, `neg`, `alert` and the text colours. No sport gets its own accent.
- The four typefaces and every type style.
- The UI kit in `components.md` and `bundle.css` and its rules: one orange a screen, status with a word, the dock, the sheets.
- The voice: the club's football manager, plain and dry.
- The icon template (component `FamilyIcons`): one pixel slab on an `accent` plinth with an `accent-deep` shaded face, on `ink`, long axis rising to the right.

## What changes per sport

| | Rugby League | Soccer | Basketball | Hockey |
|---|---|---|---|---|
| Sport line | RUGBY LEAGUE | SOCCER | BASKETBALL | HOCKEY |
| Surface | `pitch-light` / `pitch-dark` grass | `surface-soccer`, yellower grass | `surface-basketball` timber | `surface-hockey` blue turf |
| Fixtures on the icon | H posts | goals | backboards and hoops | goal cages |
| Match words | TRY, GOAL!, FIELD GOAL! | to decide | THREE!, AND ONE!, BLOCK!, STEAL!, DUNK! (basketball spec) | to decide |
| Setting | Australian | to decide | Australian | to decide |

- The surface colour is the only colour that is the sport's own. It must part from rugby's green at thumbnail size, which is why soccer leans yellow and hockey is blue turf.
- Match words follow the rugby rule: the sport's own calls, in `moment` caps on `accent`, and nothing invented.
- Pixel art (players, grounds, gear) is redrawn per sport in the same style and scale.

## Status

The Soccer, Basketball and Hockey icons and surface tokens are concepts from one template, not final art. Hockey is read as field hockey, as played in Australia.
