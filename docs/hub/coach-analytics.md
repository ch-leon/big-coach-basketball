# Where coaches drop out

Use a PostHog Trends dashboard with **Total count** for each event. Set `app_env` to `prod` for the website or `android-play` for the Play Store. Start the date window with the first build containing these events. A matching `app_build` filter is helpful for checking a release. Use `dev`, `pages` or `android-test` when testing the dashboard.

## The first two fixtures

| Question | PostHog series or formula |
| --- | --- |
| Do new coaches get to the pitch? | `first_kickoff / career_started`. Break down kick-offs by `time_to_kickoff` to see how long setup takes. The clock starts when the new career opens. |
| Do they choose to play again? | **`second_fixture_started / career_started`**. Also compare second starts with first kick-offs to see how often coaches who reached a match come back for another. Each career contributes once per step. |
| Do they coach the match? | `first_live_call / first_kickoff`, then `first_call_payoff / first_live_call`. A call counts when the coach's tactical instruction is accepted. A payoff counts when the coach actually sees a successful verdict. Required restart selections are excluded. |
| Do they use the half-time plan? | `halftime_plan_changed / halftime_plan_shown`. Both count once per fixture. An accepted attack or defence change counts even if the coach later changes it back. The denominator is coaches' half-time cards shown, including cards left untouched. |
| How do matches finish? | Break down `match_finished` by `finish_method` and `fixture_type`. Methods are watched to full time, Skip to full time, a match simulated from the club, and a forfeit or walkover. Result is win, loss or draw from the player's side, including the sporting winner in tied knockouts. |
| What makes it feel like their club? | Graph `first_signing`, `first_starting_nine_change` and `first_facility_built`, each divided by `career_started`. A player-driven Auto-pick counts if it changes the nine. Automatic injury cover, lineup previews, building upgrades and returning a demolished building with Undo do not create firsts. |
| Do they reopen the club? | `career_returned_later_day / career_started`. A later local calendar day counts once for that career on that device. It can be tomorrow or weeks later. An app left running overnight counts when the save is next opened. |

A fixture start means opening a distinct live match through Play Week. Resuming it uses the same fixture. A trial, league round, final, cup tie or series game can be the first or second. Playing at a faster speed still counts as watched. A single skipped set also counts as watched if the coach stays until full time. Forfeits and headless simulations contribute results only.

Firsts and returns cover careers created with this instrumentation enabled. Continued or imported saves with unknown history contribute fixture and half-time totals. The game keeps a small record beside each local save to remember which steps have happened. Replacing or deleting that slot clears its record. Exporting a career leaves the record on the original device. A browser with unavailable storage can count its current visit only.

PostHog rotates its anonymous visitor hash daily. Use event totals for these ratios. A career can contribute its start this week and its second fixture next week, so a weekly ratio is a trend across careers of different ages. Allow time for new starters to return. The data cannot reconstruct a person's path between days, tie a signup or install to a career, or give an exact signup-cohort retention rate.

## The demo and one-off unlock

| Event | What happened |
| --- | --- |
| `demo_completed` | Both first-day actions were saved for the Local club. Count once per enrolled career, including recovery on reload. Legacy demos keep their existing week boundary. |
| `unlock_offer_viewed` | The full-game dialog opened. `entry` distinguishes the demo gate from the title. Reopening the offer is another impression. |
| `purchase_tapped` | The Buy action began. `route` distinguishes the built-in store action and an external web link. |
| `purchase_result` | One attempt returned a bounded `outcome`. Only `confirmed` means a store adapter verified a new, live transaction for the requested unlock. `cancelled` and `failed` distinguish backing out from a technical or store failure. `test`, `already_owned` and `unverified` are separate. Restores and logins never create a purchase event. |

Start with offer impressions compared with demo completions, then taps per impression and confirmations per store tap. Filter offer and checkout events to `entry = demo` for the end-of-demo offer. Impressions and taps can repeat. These are engagement and attempt rates. Title interactions are buffered until a career opens. Following an external checkout link gives the game no confirmation of a sale.

Start measuring a career when the coach takes the Local club. [Grand Final Week](../specs/demo-prologue.md) and isolated replays never count towards career firsts. The real Local signing and build count in either order. Play Week, multi-week runs and fast-forward all wait for ownership from the first week. A failed save creates no completion or offer. Closing the offer and coming back creates a fresh impression. A retry of an owned tier cannot add a second confirmation.

The store is a local stub and prices in the UI are placeholders. A live price or conversion experiment needs a real store adapter, an actual offer and its store reporting. Use the store's proceeds and refunds for revenue. No price, receipt, account, club, player, save or fixture identifier is transmitted as an event property.
