# Features

Last updated: 2026-12-23

What's in the game, with the PR that added each.

## Match

- Live Nines match the screen draws ([PR](https://github.com/ch-leon/nrl-sim/pull/162))
- Kick contests ([PR](https://github.com/ch-leon/nrl-sim/pull/430)); Short and Long kick-offs ([PR](https://github.com/ch-leon/nrl-sim/pull/403))
- Bench of four ([PR](https://github.com/ch-leon/nrl-sim/pull/118)); traits on screen ([PR](https://github.com/ch-leon/nrl-sim/pull/105))
- Momentum line, auto-slow key moments ([PR](https://github.com/ch-leon/nrl-sim/pull/376))
- Steady tackle count ([PR](https://github.com/ch-leon/nrl-sim/pull/440))

## Coach calls

- **Long names fit on the half-time tactics card.** Player names and ratings wrap on small phones rather than getting cut off.

- Hit-up, shifts, kicks, Rush, Hold ([PR](https://github.com/ch-leon/nrl-sim/pull/159))
- Offload, Gang tackle, Grubber, 40/20, penalty choice ([PR](https://github.com/ch-leon/nrl-sim/pull/405)); Fresh legs ([PR](https://github.com/ch-leon/nrl-sim/pull/379))
- Unlocks explained, Coach calls page ([PR](https://github.com/ch-leon/nrl-sim/pull/441))
- **Left means your left on restarts.** Short Left, Long Left and their Right partners on kick-offs and goal-line drop-outs now aim to the kicking side's own left or right as they face the receivers, not the opposition's. A match parked or replayed from before this change aims those calls to the other side.

## Club and grounds

- Eleven facilities, one of each, on sixteen fixed plots. The stadium grows beside the training pitch.
- Choose a plot from Club or use the Build menu to pick a facility first. Drag or pinch to move around the grounds.
- Finance screen, season P&L ([PR](https://github.com/ch-leon/nrl-sim/pull/175))
- Weekly summary, "Why did I lose?" ([PR](https://github.com/ch-leon/nrl-sim/pull/377))

## Squad and recruitment

- **Stars mean more.** The star scale is stretched, so 5 stars is a genuine star (82+ overall, about 1–3% of the league by seasons 5–10), the league average reads 3 stars and a new Local squad about 2. A new club's recruits read about 3 stars and rise to 4½ with the Scout Office and Academy. Potential and "Grows to" use the same scale. Display only: no player changes and no new save format. Card Week Gold cards now read about 3½ stars in Local, on purpose. Spec: `docs/specs/star-bands.md`. [PR](https://github.com/ch-leon/nrl-sim/pull/1093)

- Free agents; stars cost a fee ([PR](https://github.com/ch-leon/nrl-sim/pull/147))
- Player page ([PR](https://github.com/ch-leon/nrl-sim/pull/378))
- Lineup: the nine and bench ([PR](https://github.com/ch-leon/nrl-sim/pull/186))
- Staff (`src/systems/staff.ts`): Assistant Coach, Analyst, Welfare Manager

## League and season

- Management and Roguelite share the Australian League career. New clubs start in Local, with eight clubs each in Local, Championship and Premier League. A finals title unlocks the next league (`src/content/career/`). An old Classic save is no longer loadable. Starting a League career in that slot overwrites it.
- Rivals sign ([PR](https://github.com/ch-leon/nrl-sim/pull/386)) and switch plans ([PR](https://github.com/ch-leon/nrl-sim/pull/319))
- Fictional names, rename in-game ([PR](https://github.com/ch-leon/nrl-sim/pull/401))
- Easy, Normal, Hard ([PR](https://github.com/ch-leon/nrl-sim/pull/153))

## Events

- Events deck ([PR](https://github.com/ch-leon/nrl-sim/pull/117)); wildcards, Bali trip ([PR](https://github.com/ch-leon/nrl-sim/pull/332))
- The club decision deck has 27 cards. The current rules cover choice effects, deadlines and saved follow-ups. [Club decisions spec](../specs/club-decisions.md)

## UI and accessibility

- The right edge of lineup cards responds to taps on small landscape phones without losing the pitch’s scroll cue ([#746](https://github.com/ch-leon/nrl-sim/issues/746)).

- Broadcast Quiet look ([PR](https://github.com/ch-leon/nrl-sim/pull/381))
- 5-tab bar ([PR](https://github.com/ch-leon/nrl-sim/pull/436)). On a phone, the game plays in landscape: holding it upright shows “Turn your phone sideways” with a Cards shortcut in Card week careers, and the Android app locks to landscape.
- Three-tap onboarding, Undo ([PR](https://github.com/ch-leon/nrl-sim/pull/380))
- Text size, non-colour cues ([PR](https://github.com/ch-leon/nrl-sim/pull/385))
- Touch polish: press feedback, motion tokens, mis-tap guards, scroll cues ([PR](https://github.com/ch-leon/nrl-sim/pull/617))

## Labs

- In Settings on current builds (`VITE_DEV_SETTINGS`, on until launch); `?labs=1` still works; every experiment off by default ([PR](https://github.com/ch-leon/nrl-sim/pull/438))

## Under the hood

- Content packs ([PR](https://github.com/ch-leon/nrl-sim/pull/375)); storage adapter ([PR](https://github.com/ch-leon/nrl-sim/pull/374))
- Demo gate ([PR](https://github.com/ch-leon/nrl-sim/pull/373)), paywall ([PR](https://github.com/ch-leon/nrl-sim/pull/384)), behind the flag
- Brand config ([PR](https://github.com/ch-leon/nrl-sim/pull/382))
- Android test APK ([PR](https://github.com/ch-leon/nrl-sim/pull/394)); CI ([PR](https://github.com/ch-leon/nrl-sim/pull/442))

## Recently added

- **Feel the BIFF.** On Android phones a punch you land gives one buzz and one you cop gives two. Blocks are a light tick, heavies and counters hit hardest, and a man going down gets the longest of the lot. Misses stay quiet. Settings ▸ Vibration turns it off, and it stays off with reduced motion. The fight itself is unchanged. [#1804](https://github.com/ch-leon/nrl-sim/issues/1804)
- **The kicking side chases kick-offs.** On every kick-off and goal-line drop-out, the kicking side no longer runs to its spots and waits for the catch. While the ball is in the air, everyone except the fullback runs up to the line 10 m short of where it comes down, closing in on the catch as it falls. They arrive as it lands but don't contest it, unless the kick was a Short, whose chasers still go all the way for the ball. The catcher's two nearest teammates come in behind him to support instead of waiting in shape. A match parked before this update restarts from its kick-off. [#1796](https://github.com/ch-leon/nrl-sim/pull/1796) · [Coach calls](../specs/coach-calls.md)
- **Real sounds.** Every computer-generated beep and hiss is gone. The crowd is a real football ground that lifts as you near the line and erupts when you score, groans when you concede and lets you know when your kicker shanks one. The whistle is a whistle, the hooter is an arena horn, and tackles sound like bodies hitting the deck, with several takes so they don't repeat. All free (CC0) recordings: [audio credits](../audio-credits.md). A kick taken on the full thuds into the catcher's hands. It also fixes a blast of full-volume crowd at the start of every match, and a burst of crowd hiss each time a kick was caught. [#635](https://github.com/ch-leon/nrl-sim/issues/635)
- **The launch demo is two real club weeks.** Take over the Redcliffe Reapers on their own grounds, check the squad, pick your side and coach a home semi-final. Win it and the Grand Final is next week. Lose and it stands, with a free replay or Mick's call. Close the game at any point and pick up where you were. It has a save of its own, so your careers are never touched. Behind the commercial switch, which stays off by default. The other coach has a go at your captain on breakfast radio, so send him a snag or go on air. A big hit in the semi is likely to end in BIFF. Either way, Big Kev’s Discount Caravans buys the club and Kev gives himself your job. Then Mick rings about a paddock, nine blokes and one working floodlight. Your new club’s first day is free, and the full game is only offered when you tap Play Week 1. [#1321](https://github.com/ch-leon/nrl-sim/issues/1321) · [Demo](../specs/demo-prologue.md#two-club-weeks-1321-20-december-2026)
- **Players remember a promise.** If you took on *Give me three games*, that player brings it up when his renewal opens: you kept it, you broke it, or it got cut short. It sits beside **Renew** on his Deal tab, with a short version on his Contracts row. An injury, a ban or a season short of games never counts as breaking it. It's only words: his asking price, morale and form don't change. This is a first try; if nobody notices the line, it goes. [#1777](https://github.com/ch-leon/nrl-sim/issues/1777)
- **The board tells you why.** The season review now says in one sentence why the board feels the way it does: every goal met, which ones you missed and by how much, or that patience is gone but nobody sacks a premiership coach. Old seasons opened from History give their own reason. Goals, patience and sackings work as before. [#1776](https://github.com/ch-leon/nrl-sim/issues/1776)
- **A proper build-up to kick-off.** Three animated openers take turns: steel shed doors that slam and blow open, spotlights in a blacked-out ground, and two packs meeting head-on. Finals, round 1 and your first match against a club open with the matchup, each side's key man, the keys to the game and a line from Mick. Other matches show the matchup alone. Then fire goes up and both sides run out of the tunnel to their spots. The second half has its own: the score, one thing to fix, and they run back on. A new track, "Scrum Call", is already pumping when it opens and hits its riff as they run out; finals keep the anthem. Tap to skip. With reduced motion you get still cards and the players fade in. Match results are unchanged. [#1766](https://github.com/ch-leon/nrl-sim/issues/1766), [#1784](https://github.com/ch-leon/nrl-sim/issues/1784)
- **Someone jumps into dummy-half.** When your hooker gets tackled or is stuck miles from the ruck, the nearest free teammate fills in, forwards first. Before this the hooker rolled the ball back to himself. He still does most of the passing, so a quick, fit hooker is worth having. [#1762](https://github.com/ch-leon/nrl-sim/issues/1762)
- **Know what you're doing before a BIFF.** The intro says whose foul set it off and what a win is worth. Your first one on a device stops on the controls before the clock runs: watch for the call above your rival's head, block late or lean back, then punch on "Open!". Tap ? to see them again, or pause the fight. The fight itself is unchanged. [#1764](https://github.com/ch-leon/nrl-sim/issues/1764)
- **Sign the next player straight away.** In Recruit on a phone, the Undo message after a signing no longer covers **Player page** and **Sign** when you pick another player. The sheet moves up to make room for it. [#1747](https://github.com/ch-leon/nrl-sim/issues/1747)
- **One Line him up at a time, and the tray says so.** While one Hitman's Line him up is on, his tile reads "called" and another Hitman's reads "one at a time". Once the first lands his big hit, the second can go. [#1661](https://github.com/ch-leon/nrl-sim/issues/1661)
- **Taps you can feel.** On Android browsers, tabs, cards and player rows give a light tick, main buttons a firmer one, and a signing or a new building its own double buzz. Settings ▸ Vibration turns it off, and it stays off with reduced motion on. iPhones and the installed apps don't buzz yet. Switching screens now fades the new content in under a steady header, the open tab's underline draws out from the middle, and rows in Drills, the Kit bag and the board's goals light up under your finger.
- **Morale counts on match day.** A happy player has surer hands and a sharper head. A cranky one drops more ball and gets caught ball-watching. Each man plays on his own morale, his speed and strength never change, and his Record tab shows what it's worth. If the whole side runs out flat and loses, the match report says so. Card Week matches leave morale out. Awaiting Leon's sign-off on the size. [Tuning](../specs/BAK-208-tuning.md#morale-in-the-match)
- **The ground you've built, every home match.** Each Grandstand level now has a tested stand of its own: the hill, then more seat rows and a roof, with the crowd filling seats from that day's gate against capacity (a sell-out fills them, closed gates empty them). The Sponsor Board and Canteen show at their own levels, away grounds stay sized by the host's league, and the stand reads the same Grandstand level as your gate takings. Match results are unchanged. [#824](https://github.com/ch-leon/nrl-sim/issues/824)
- **Try scorers with a bit more cheek.** Besides the fist pump, point, leap and knee slide, a scorer can now kiss the gun show, cup an ear to the crowd, ride the jet ski home or take a bow. Each reads in the close-up from either end of the ground and on any build, and the ball stays tucked. Who does what comes from the scorer and the try, so a replay shows the same one and results are unchanged. From behind, the bow is a smaller dip that keeps his number clear of his hair and arm. With reduced motion on the jet ski stops bouncing. [#1615](https://github.com/ch-leon/nrl-sim/issues/1615)
- **See the win before the score card.** When a match you are watching ends, the camera finds the winners celebrating and the losers with their hands on their heads, and holds there for about two seconds before the full-time card opens. Tap to go straight to the card. Faster speeds shorten the wait, and Skip still opens the card at once with the winners celebrating behind it. Your result is saved at the whistle either way. [#1728](https://github.com/ch-leon/nrl-sim/issues/1728)
- **Kicks with some balance behind them.** On grubbers, drop kicks and shots at goal the kicker now leans over the ball, swings through with his arms and sets the boot down again, the way punts already did. A grubber stays low to the grass. Where the ball goes hasn't changed. [#1618](https://github.com/ch-leon/nrl-sim/issues/1618)
- **More faces in the squad.** Players now turn up with crops, side parts, curtains, bleached buzz cuts, perms, afros, curl fades, locs, cornrows, topknots and the odd horseshoe hanging on for dear life. Eyes, noses, whiskers, freckles and swollen ears vary too, and scrum caps have more panel patterns, some with a mullet poking out the back. The look follows a player from his card to the match, the kit preview and the grounds. Players in a current career keep their colouring and style of hair but may come back with a fresh cut. The captain stays as he was. [#1616](https://github.com/ch-leon/nrl-sim/issues/1616)
- **Mad Monday came early.** About eight players in ten now turn up with something extra: a trucker cap, a traffic cone, servo wraparounds, a gold hoop, bright pink hair, a fete tiger face or a permanent wink, from 51 looks in all. They wear it on their cards, in matches, at training and around the grounds, and it never changes how they play. Players in a current career pick theirs up when the game updates. The captain on the title screen stays as he was, and the referee has kept it professional. [#1768](https://github.com/ch-leon/nrl-sim/pull/1768)
- **Standing players have some life.** Before a kick-off, penalty or conversion, players shift their weight, look across for the ball, shake out their arms, put their hands on their hips or point out a team-mate, each in their own time. Tired players go hands on hips more often. While the ball is live, only those well away from it move, and only a little. With reduced motion on they stand still. [#1724](https://github.com/ch-leon/nrl-sim/issues/1724)
- **See who scored, and what he does about it.** After a try the camera moves in on the scorer as he gets up and stays with him through his celebration, about four seconds in all at 1×. His mates pull up beside and behind him instead of standing in front, and a goal post in the way fades. Tap Play on to go straight to the conversion. Faster speeds take no extra time, and with reduced motion on the camera stays back. [#1568](https://github.com/ch-leon/nrl-sim/issues/1568)
- **Cleaner tries.** A defender beaten on the way to the line now finishes his fall, stumble or empty wrap and gets up in view instead of snapping upright as the try is given. The scorer keeps one ring under his feet from the dive to the end of the celebration. [#1720](https://github.com/ch-leon/nrl-sim/issues/1720)
- **Your club on the title screen.** The title shows a corner of the ground under lights, with the captain and six players from the club you played last, in its colours. With no saves it shows the opening club. New Club has the same ground, darker and without players, and its crowd and stands follow the colours you pick. The picture is still for now; which version to animate is open. [#1723](https://github.com/ch-leon/nrl-sim/issues/1723)
- **Haircuts you can pick from behind.** Every haircut has its own shape and neckline when a player faces away, and black or dark brown hair shows its strands. Braids hang in ropes over the collar, so the captain's back on the New Club screen no longer looks like a second face. Faces and side views have not changed. [#1719](https://github.com/ch-leon/nrl-sim/issues/1719)
- **Import during a match.** Replace a career from the pause menu and the incoming club keeps its own match progress. ([PR #1684](https://github.com/ch-leon/nrl-sim/pull/1684))
- **Mick Dorney has a proper portrait.** The football manager is drawn with the same painters and in the same frame as the players: navy cap, grey hair, gold polo. He appears in the introduction, tutorial, inbox, decisions, week summary and prologue, and looks pleased, worried or straight to suit the line. On the shortest phones the week summary no longer cuts off his line. [#1726](https://github.com/ch-leon/nrl-sim/issues/1726)
- **A closer look at your club.** The club grounds open close enough, on a phone, tablet or laptop, to see who is training and which building is which. Drag or pinch to see the rest. A brand-new club has players passing and running drills, the coach, physio and groundskeeper at work, and training gear on the turf. In an away week you open on the squad boarding the bus, and anyone left out trains at home. Players at the grounds now have the same faces, hair and headgear as in a match. ([#1727](https://github.com/ch-leon/nrl-sim/issues/1727))
- **Tidier club grounds.** The boundary fence and the trees now pass behind the grandstand at every level. On fully upgraded buildings the light poles stand either side, clear of the doors and signs. ([#1721](https://github.com/ch-leon/nrl-sim/issues/1721))
- **Side navigation on every landscape phone and tablet.** The week, club tabs and Play Week sit down the left in the browser and in the native apps, including on narrow phones and at Large and Larger text. The rail stays slim on narrow screens, the week menu opens beside it, and the sheets use the height the bottom bar used to take. Desktop keeps the bottom dock.
- **Club names read in full at full time.** The full-time card no longer cuts long club names short ("CAVEHOLE CRUSH…"). Each name wraps onto a second or third line beside the score, a little smaller on a short phone, and the card still fits without scrolling at 844×390 and 568×320, at Larger text too. [#1713](https://github.com/ch-leon/nrl-sim/issues/1713)
- **Sign stays in reach on a short phone.** In Recruit, a long name or a notice at the foot no longer pushes **Sign** out of the bar under the cards. Player page and Sign keep their place on the right at every text size. The fee and wage come first on the left, and the player's lines after them, scrolling when they don't fit. [#1744](https://github.com/ch-leon/nrl-sim/issues/1744)
- **Native Settings.** Open the studio privacy policy or support page before starting a career or while playing. The optional native closed test keeps the whole career free and disables analytics and developer settings.
- **A town outside the match-day ground.** Past the terraces there is now a street, a full car park and parkland with the club grounds' own trees, in place of the flat green blobs. It stays duller than the crowd and the pitch in every light, and a small ground shows more of it. [#1725](https://github.com/ch-leon/nrl-sim/issues/1725)
- **Supporters drawn like the players.** The stands and the hill are filled with the same style of faces as the field: caps, beanies, bucket hats, scarves, beards, braids and a few kids, in both clubs' colours. They smile when their side is on top, hold a scarf overhead for a try, gape at a high ball and put their hands on their heads when it goes wrong. They are toned down so the play still stands out. [#1617](https://github.com/ch-leon/nrl-sim/issues/1617)
- **Smoother live matches with the 88 px players.** Running players reuse more of their cached frames, so a live match repaints far fewer of them each second. A planted boot now steps on a 2 px grid and can sit up to a pixel from its exact turf point. [#1708](https://github.com/ch-leon/nrl-sim/issues/1708)
- **Smoother live matches in the Android and iPhone apps.** The app's code is no longer scrambled in a way that slowed the match screen. On a throttled phone-sized test a live match went from about 40 to about 90 frames a second. Not yet measured on a real phone. [#1708](https://github.com/ch-leon/nrl-sim/issues/1708)
- **Roguelite after dismissal.** See how many opening cards are safe, inspect the names and retry any missing saves before picking a new club. [#1466](https://github.com/ch-leon/nrl-sim/issues/1466)
- **Roguelite save imports.** Weekly challenges need their own rules. If you open one here, the game points you back to the challenge build and keeps your club safe. [#1452](https://github.com/ch-leon/nrl-sim/issues/1452)
- **Roguelite card library.** Your first season review lists opening cards confirmed in your library. Retry any missing saves there or in History, then bring up to three into your next club. [#1416](https://github.com/ch-leon/nrl-sim/issues/1416)
- **Real pictures on the club's cards.** Build cards show the building at its level, drills show your own players at it, and every sponsor and outreach day has its own scene. Tags, levels and prices sit clear of the picture, and anything still locked is grey. [#1722](https://github.com/ch-leon/nrl-sim/issues/1722)

- **Save & quit.** If the game can’t save, your club stays open. Retry the save or keep playing. ([PR #1685](https://github.com/ch-leon/nrl-sim/pull/1685))
- **Shorter Roguelite stat labels.** Cards show 46.1 → 56.1 instead of long decimal tails. Saves and matches keep their full precision. [#1388](https://github.com/ch-leon/nrl-sim/issues/1388)

- **Same name, separate stats.** Two teammates can share a name without sharing tries, match XP or awards. Curfew Cover, commentary and match reports credit the player who made the play. ([PR #1686](https://github.com/ch-leon/nrl-sim/pull/1686))
- **Roguelite week summary.** Pick appears only while a new offer still has a choice left. Taking both cards, adopting a Decree or passing from the match result clears the reminder. A partially used offer stays available. [#1383](https://github.com/ch-leon/nrl-sim/issues/1383)

- **Holding a specialist for later.** If a Roguelite recruit falls short of the current squad, the card names the player to beat and shows both ratings. You can keep the offer for a later squad change. [#1304](https://github.com/ch-leon/nrl-sim/issues/1304)

- **Reachable building goals.** The board now counts buildings you can afford and fit on the grounds. A full club won’t be asked to build a thirteenth facility. ([PR #1687](https://github.com/ch-leon/nrl-sim/pull/1687))
- **Your first five League games.** A fresh Local or Academy Roguelite club tracks the opening five official League results. Five wins earns Perfect start. The season continues regardless of the result. [#1278](https://github.com/ch-leon/nrl-sim/issues/1278)

- **Advancing with an injured squad.** If a player will recover by kickoff, advancing several weeks now counts them before warning you about a forfeit. ([PR #1688](https://github.com/ch-leon/nrl-sim/pull/1688))
- **Clearer Decree requirements.** If squad availability changes before adoption, One Last Dance and Super Sub explain the age or bench requirement before you try to nominate a player. [#1304](https://github.com/ch-leon/nrl-sim/issues/1304)

- **Updating with two clubs open.** Reloading a new version in one tab leaves the other tab’s match running. You can update that tab after full time. ([PR #1694](https://github.com/ch-leon/nrl-sim/pull/1694))
- **Start Roguelite from New club.** Choose Roguelite on the Start screen, open eight cards and play a Local or unlocked Academy career. Save slots show which runs are Roguelite. Management stays selected for every fresh setup. [#1313](https://github.com/ch-leon/nrl-sim/issues/1313)

- **UK careers offline.** Opening a UK career online stores its league pack for offline play. If the pack is missing, the title screen offers a retry and keeps other careers available. ([PR #1695](https://github.com/ch-leon/nrl-sim/pull/1695))
- **Six ways to fund a club.** Compare the full cost, contribution and amount due for facilities, plays and player deals, or back a veteran to start. The new Roguelite catalogue now contains 120 definitions across all sources. [#1303](https://github.com/ch-leon/nrl-sim/issues/1303)

- **After a dismissal.** Keyboard focus starts on New club. You can no longer open Squad or another screen behind the dismissal notice. ([PR #1696](https://github.com/ch-leon/nrl-sim/pull/1696))
- **Prepare for a single match.** Inspect both sides of six new tactical trades, then stage one for the next eligible kick-off. A lost starter or changed tactic can put it on hold. [#1302](https://github.com/ch-leon/nrl-sim/issues/1302)

- **Back from a menu.** On Squad, Back or Escape closes the gear or Sort menu first. Press Back again to leave Squad. ([PR #1697](https://github.com/ch-leon/nrl-sim/pull/1697))
- **Train a pair.** Choose two eligible players, check their ceilings and see the cost to a mentor before training. Six partner drills can appear in a weekly pick. [#1301](https://github.com/ch-leon/nrl-sim/issues/1301)

- **Turning your phone.** While the rotate message is up, the keyboard can’t change your setup behind it. Turn back to landscape to continue where you were, including during a Grand Final choice or BIFF. You can still use the opening pack and library, Card Week picks and hand, In play and signing reviews, and Last match impact and its report while holding the phone upright. ([PR #1698](https://github.com/ch-leon/nrl-sim/pull/1698))
- **Eight new sponsor challenges.** Use a clean sheet, away win, home run, defensive record, spread of try scorers, bench try, real local derby or settled halves to earn club cash. The offer names the actual fixtures. [#1300](https://github.com/ch-leon/nrl-sim/issues/1300)

- **Four tactical Decrees.** After five League matches, build around the kick chase, compress the middle, promote a used substitute or back your sliding defence. A change after kick-off cannot stack the effect. [#1299](https://github.com/ch-leon/nrl-sim/issues/1299)

- **Seven options up the middle.** Build around an offload, develop a young hooker or make room for a short bench spell. The same fees, cap and squad limits apply to all 18 specialists. [#1298](https://github.com/ch-leon/nrl-sim/issues/1298)

- **Specialists for the edges.** Choose between fullback cover and offload support, a finishing winger, two different centres and a territory kicker. Each specialist shows two strengths and a weakness before signing. [#1297](https://github.com/ch-leon/nrl-sim/issues/1297)

- **Roguelite attack coaches.** Hire Width or Kicking from the founding or match pool. Razzle can turn up in weekly picks once the club meets the supporter requirement. [#1296](https://github.com/ch-leon/nrl-sim/issues/1296)

- **Footwork, fends, territory and tackling.** New Roguelite packs can deal Dancing Feet, Don’t Argue, Big Boot and Hitman. The targeting screen shows who suits each trait and the level they would gain. [#1295](https://github.com/ch-leon/nrl-sim/issues/1295)

- **Four new Roguelite Decrees.** Play expansive football, field a young side, nominate a Super Sub or back a veteran for One Last Dance. Each choice lasts until season close. [#1294](https://github.com/ch-leon/nrl-sim/issues/1294)

- **Specialist signings.** A fast winger, impact prop, veteran halfback, young centre and utility five-eighth bring visible strengths, weaknesses, wages and signing costs to new Roguelite careers. [#1293](https://github.com/ch-leon/nrl-sim/issues/1293)

- **Six Roguelite traits.** Give a player Offload King, Jets, Brick Wall, Workhorse, Pickpocket or Poacher. Matching copies raise the same player’s trait up to level III. [#1292](https://github.com/ch-leon/nrl-sim/issues/1292)

- **Founding partnerships.** Revealed recruits and traits can show a two-card Cut-out or Offload route before you spend, including any required lineup or playbook change. [#1291](https://github.com/ch-leon/nrl-sim/issues/1291)

- **A lapsed offer says which one.** A mission offer's lapse line now names the week it turned up: "Open the New Roundabout, offered in Week 21, has lapsed." Two Roundabout offers that lapse in one season no longer read word for word the same, in News or as toasts. [#1669](https://github.com/ch-leon/nrl-sim/issues/1669)
- **Quick play-the-ball.** At ×1 you can watch the whole play-the-ball at normal speed. Get up quickly and the defenders still walking back are on their heels: a man short of the 10 m line is easier to bust until the next tackle, so the play after a quick play-the-ball makes more metres and about twice the line breaks of a normal one (live.shortLineBust 0.6, engine revision 46). [#1630](https://github.com/ch-leon/nrl-sim/issues/1630)
- **Camp focus and Local squad setup.** Tap a training focus in Skills Camp or a squad preset in Roguelite setup. The current choice stays highlighted.

- **Pick players by card.** Skills Camp shows eligible squad members with their portraits, positions, stars and fitness. Lineup → Roles uses the same cards for captain and goal-kicker, with Automatic still available for either role.

- **Run it out of in-goal.** A defender who catches a kick or wins the race to a grubber can run it back. The chase has to tackle the ball carrier in-goal to force a goal-line drop-out.
- **Trait tiers, Gold rival stars and The Go-Fasters.** Trait levels now show as Common, Rare or Gold on trait chips, player cards and gear cards. A strong rival club's best player carries a Gold trait, and rivals use their specials in a match, with their card shown. The Lineup lists your sheet's specials under the nine, and the rival's when you know their squad. Win the Open Cup final and The Go-Fasters go in your kit bag: Gold boots that lend the wearer Jets III. [#1584](https://github.com/ch-leon/nrl-sim/issues/1584)
- **BIFF!** A high tackle, a big hit or a messy ruck can stop play once a match. Control your own player for up to ten seconds. Swipe down to pull their jumper, tap Punch for a jab, hold for a heavy or block late to counter. Both players go to the bin. The winning side gets a lift for its next set. Skipped fights settle automatically. [#329](https://github.com/ch-leon/nrl-sim/issues/329)
- **Goal-line defence.** When the ball is played inside the last 10 m, the defensive line now sets up on its own try line. The fullback can still cover a kick in the in-goal. [#1629](https://github.com/ch-leon/nrl-sim/issues/1629)
- **Toasts say a thing once.** A toast whose news has already shown, or is already waiting, doesn't pop again (a lapsed mission offer, an event's outcome, a decision), and one about something already settled goes unseen: "Decision needed" once the card is answered or has taken its default, "will sit out a week" once the ban is served. A fresh offer that lapses is still its own toast. The inbox keeps every line as before. [#1645](https://github.com/ch-leon/nrl-sim/issues/1645)
- **Fix: a lost team sheet no longer stalls a League mini mission.** If your League game is played but its team sheet isn't kept for the mission, "Earn the jumper back", "Two weeks on the stairs", "Give me three games" and "Make me a prop" now log the week as paused ("No team sheet was kept for the game.") and the week settles and saves. Before, the week failed with "The settled interval is invalid" on every reload. No save holds the gap, because the week never settled; reloading the week before now plays through. No new save version. [#1535](https://github.com/ch-leon/nrl-sim/issues/1535)
- **Coach calls pause the match.** Tap COACH to take your time choosing a call. Make a call or tap COACH again to resume at the speed you selected. [#1631](https://github.com/ch-leon/nrl-sim/issues/1631)
- **Wages and awards say what they mean.** Squad's summary no longer reads "wages $x/wk", which looked like a weekly bill: it shows the salary cap used against the cap, as Finance does, and its tooltip adds that wages sit on the cap, not your cash. The season review's Player of the match line counts "awards this season": every club match gives one, watched or simulated, so "in matches you watched" was wrong when matches were skipped. [#1647](https://github.com/ch-leon/nrl-sim/issues/1647)
- **Decisions don't repeat a season later.** A decision card drawn this season or last now waits while one you haven't seen lately can be drawn, so "Curfew went missing … The raffle was Tuesday" no longer comes back word for word the next season about another player. If every card that fits the week is that recent the draw still goes ahead, so decisions turn up as often as before. Older saves start with no memory of past draws. No new save version. [#1646](https://github.com/ch-leon/nrl-sim/issues/1646)
- **A tidier Season sheet.** SEASON ▸ Fixtures and Ladder open with one line over the ladder: the league's name, then a chip for the board ("On track" and patience pips), the career path, and the season's cups and camps. Tap a chip to open that block, tap again to close it. The ladder shows straight away, even on a phone on its side. The next-match card names the club as the ladder does ("@ Cutters"), and the repeated week line under it is gone. [#1651](https://github.com/ch-leon/nrl-sim/issues/1651)

- **A signing's Undo stays readable.** After SIGN on Recruit the card still stamps SIGNED and flies to the Squad tab, but now under the toast, so the "Signed … UNDO" line is never covered by the card on a phone on its side. The Undo is unchanged: 5 seconds, the same as a build's. [#1656](https://github.com/ch-leon/nrl-sim/issues/1656)
- **Room to see on a phone on its side.** The original short-landscape rail gave Club, Squad, Training and other sheets back the bottom dock's height. On a Galaxy A54 with the system bars up, a player's page went from about 32px of stats to about 150. On Android the status and nav bars stay hidden: a swipe from the edge shows them for a moment, and they hide again whenever the game gets the screen back. [#1633](https://github.com/ch-leon/nrl-sim/issues/1633)

- **Reviewing contracts keeps your league choice.** At a League season's end, Confirm league warns when players' deals are about to end. Taking Review contracts now opens Contracts with "◂ League" as the way back. Renew who you want, go back, and the league sheet still has your league selected, with a line saying who is still leaving. One more tap on Confirm starts the next season, without the same warning again; the warning only returns for a player you haven't seen on it. Reopening the sheet from the dock keeps the choice too, until you confirm or load another career. While the league is still to be chosen, the inbox's decision cards are greyed out and say "Choose a league first" on the card. [#1644](https://github.com/ch-leon/nrl-sim/issues/1644)
- **Training says who spends your stat points.** In a League career you spend stat points yourself by default, but TRAINING's weekly focus still claimed it auto-spent them. Now, while Spend points myself is on, the focus says you spend points on each player's Stats tab, counts the points waiting across your squad and links straight to Settings. The auto-spend wording shows only when points really do spend themselves ([#1642](https://github.com/ch-leon/nrl-sim/issues/1642)).

- **[Starting a club and finishing a season](https://github.com/ch-leon/nrl-sim/issues/1626).** The game starts painting the grounds in spare time on the title screen. A moving footy shows that the game is working after Start or Continue. The phone can show the next loading stage before it draws the club controls. Skipped matches record events without building the player artwork for each event. The weekly receipt prepares player portraits during the payout animation. At season end the league chooser shows progress while it prepares your options and starts the new season. Closing the dialog before the save cancels the choice. The web download is smaller because the game and background workers share the player and stadium drawing code.

- **[Grounds, match entry and Play Week](https://github.com/ch-leon/nrl-sim/issues/1626).** The grounds reuse matching player poses and paint the pitch in one pass across each row. Touch judges only draw backup artwork if needed. Play Week gives the phone a chance to handle input before settling the week. SEASON ▸ Events combines intermediate updates and shows the result when the week settles. The inbox keeps its count current while notices share a layout update.

- **Back can't skip the demo's paywall.** On Android, the system Back button closed your first day at your new club, the free build and signing and the offer after them, and dropped a locked demo into the full club, where it could sign more players for free. Back now steps out of a list of choices to the ground, and otherwise does what "‹ Careers" or "Later" does: back to the title. Anything else that closes that screen before the game is unlocked also goes back to the title. Buying the game still opens the club straight away.
- **Finance counts your match payments.** Finance → This week has a Match payments line in place of the old Grant: what every match left this season pays you, home or away, spread over the weeks left like the home gates. Net, and the "/ week" figure on the Finance button, include it, so in a League season Net now lands within a few per cent of what the bank actually gains over two rounds and the quiet week after them, where before it showed the home gates alone, about a sixth of it. The Season P&L calls the same money Match payments too; the Ledger's Income column is still match payments plus sponsors. Sponsor money, win bonuses and the boot deal are still left out of Net. [#1643](https://github.com/ch-leon/nrl-sim/issues/1643)

- **Rivals protect a big lead again.** A rival 12 or more points up now tightens its plan (Grind, Compressed) at a try in the last 15% of the match, as the break rule intended. The rule counted match minutes and waited for minute 12, which a 2 × 2:30 match never reaches, so it had been switched off since halves went to 2:30. The threshold is now a share of regulation time (`breaks.tightenFromShare`, 0.85), so it holds at any match length. Matches where no rival leads by 12 late are unchanged. [#1634](https://github.com/ch-leon/nrl-sim/issues/1634)

- **New app icon and splash, and the paywall in the test APK.** The icon is now Leon's isometric pitch with goalposts, on the app's ink colour: the home-screen and browser icons, the Android launcher icons and splash, and the iPhone icon and launch screen. The Android test APK now plays as a player's install will: Grand Final Week, the demo and the paywall, buying through the local test store at no charge. The iPhone build does the same when built with `VITE_COMMERCIAL=1`. The Play bundle, the production site and GitHub Pages are unchanged.

- **The anthem.** Music is back, for the big moments only. The title screen plays the vocal anthem, "Big Coach". The teams run out to about 15 seconds of its riff at your kick-off, a win ends on the song's final hit instead of the synth sting, and a Grand Final win gets the sung final chorus. Nothing plays under the footy itself or around the club. The music follows the Sound volume and Mute, and a muted game stays quiet on the title too. [#977](https://github.com/ch-leon/nrl-sim/issues/977)

- **Kev's Last Pair: gear that reaches the match.** Kev's Specialist Session now turns up now and then from Round 1 on the Missions list (one of your best nine, one week, 60 Snags) until you have his boots. Back home he brings Kev's Last Pair, a Rare pair of boots that lends their wearer Big Boot II, or one level above his own Big Boot if that is higher, never above III. Put them on a player in the Kit bag and, once they have worn in a week, his next match sheet carries the trait for real: its longer, truer kick, its cue and its label. Take them off and the next sheet is as it was. The Kit bag card and the change-gear confirm say what the boots lend and what that opens. The player page shows the lent trait on a card with the gear icon and "Lent", and the Lineup shows it as a small gear-marked tag on his card. The other nine items, free swaps, one item a player and the week to wear in are unchanged, and a match with no lending gear worn is the same match as before. The special it opens, The big one, arrives with #1582; until then the boots lend the trait alone. The gear never enters the match: the boots lend a trait when the coach's sheet is built, and nothing under `src/match` imports gear. No new save version. [#1583](https://github.com/ch-leon/nrl-sim/issues/1583)

- **Quicker club screen.** The grounds reuse the same floor until a path changes. Buildings, players and markers still move independently. Advancing several weeks updates the dock badges together.

- **[Exceptional match moments](../plans/2026-12-chibi-art-and-animation.md#exceptional-match-moments).** A big hit can bring down lightning. A prop can knock a tackler out of both boots. Sell a dummy and the defender might tackle a training bag. Watch for wings at a high catch, birds circling a beaten tackler and a fiery dive over the line. Turning on Reduce Motion skips these effects from the next frame, even during a replay.

- **Big hits, bumps and breaks.** Watch a runner fold backwards, a prop knock a defender clear of his stride or a carrier drag a tackler until his grip slips and he drops to his knees. A defender who buys a dummy can wrap both arms around thin air. High catches now have a bigger leap, and scorers stretch out and slide before getting up. [Match animation notes](../plans/2026-12-chibi-art-and-animation.md#contact-deception-and-finishing)

- **Sidesteps and fends.** A beaten defender can skid, drop to a knee, dive through empty space or hit the grass twice. Look for a flying boot, a glass shatter or a crater on a standout play. The [animation plan](../plans/2026-12-chibi-art-and-animation.md#sidesteps-and-fends) covers how the game chooses a reaction and how reduced motion works.

- **New player artwork throughout the game.** Players use the 88 px artwork in matches, the kit designer, training, honours and Individual Challenge. The same profiles carry through recruitment, team selection and the club grounds. [Art and animation plan](../plans/2026-12-chibi-art-and-animation.md)

- **Recognise a runner.** Players carry their squad portrait expression onto the pitch. A call, celebration or tackle changes it for the moment. Watch for the different scrum-cap panels, swinging ponytails and broader shoulders of stocky forwards. When a runner turns upfield, watch his studs lift off the turf and his carrying elbow swing back as the opposite hand rises. The ball stays tucked against his chest and comes back into view when he turns. [#1401](https://github.com/ch-leon/nrl-sim/issues/1401)

- **See both sides of a kit.** New Club shows the opening captain in your colours. Kit & colours shows the home and alternate strips on a player from your team sheet, including his number. On narrow screens, tap Front or Back to turn both figures together ([#1415](https://github.com/ch-leon/nrl-sim/issues/1415)).

- **Match atmosphere.** Look for worn grass in front of the posts, long shadows at dusk and pools of floodlight at night. Rain splashes under the players and leaves turn in the wind. Reduced motion thins the rain and leaves and removes the splashes and leaf spin, including when you turn it on during a match. [Match atmosphere #1613](https://github.com/ch-leon/nrl-sim/issues/1613)

- **The big one and Line him up.** A kicker with Big Boot II or III brings The big one: with the ball from tackle 4 and from 40 m out or further, tap his face in the Specials row and the last-tackle kick is his, with his Big Boot counting double. A 40/20 call goes with it and reaches from deeper. It comes off on touch inside their 20, 45 m gained, a 40/20, a drop-out or the ball regathered. A player with Hitman II or III brings Line him up, the first special you call in defence: while they have the ball the Specials row shows his face, and from their next set to the end of the half his Hitman bonus to the chance of a big hit counts double on his own square tackles, at Hitman II or III. It comes off when he makes a big hit. [#1582](https://github.com/ch-leon/nrl-sim/issues/1582)

- **Flat chat.** A player with Jets II or III brings a special too. With the ball on any tackle but the last, tap his face in the Specials row: at the next play-the-ball his tank fills, a blown tank clears, and for the rest of the set he can sprint twice as long. The dummy-half throws the next pass straight to him, and he busts tackles more often for the rest of the set: his first tackle with Jets II, every tackle with Jets III. It comes off on his line break, his try or 20 m on one carry ("Flat chat: gone, 42 m"). Rivals' flyers go flat chat when they have room. [#1581](https://github.com/ch-leon/nrl-sim/issues/1581)

- **Call Posts charge.** A prop with Wrecking Ball II or III brings a special into the match. With the ball near the posts, the COACH tray shows his face in a Specials row: tap it and the short ball goes to him at the next play-the-ball, once a half. Leave it and he calls it himself late in the half. Rivals' props call theirs too. Whenever one fires his card slides in from the side with one of Mick's lines, and the tag over COACH says how it went. [#1580](https://github.com/ch-leon/nrl-sim/issues/1580)

- **What won it.** The match report now says what a special or a trait did. After the lessons and before the two sides, up to three rows, each a small card, a verdict and a line from Mick: a special that came off (your own call first), then the trait credited most often. A rival's special that came off comes up as What cost it. A match with neither shows no section. The lent-gear row waits for its own follow-up now that gear reaches the match. [#1585](https://github.com/ch-leon/nrl-sim/issues/1585)

- **The board wants.** The top of SEASON ▸ Ladder lists every board goal from round 1, each On track, At risk or Off track; tap one to see where you stand ("You're 11th on 14 pts; 8th has 20. 4 rounds left."). Board patience, Card Week strikes and, in Roguelite, the academy goal sit in the same block. The same block is Staff & Board's Board segment once it opens at round 4, and the Staff & Board tile now names the worst goal ("Top 4 · at risk") instead of board patience. [#1379](https://github.com/ch-leon/nrl-sim/issues/1379)

- **Club honours.** See your captain celebrate a minor premiership beside the shield. History shows the trophies, the season you won them and the Gold Laces when you earned them. The Champions Series has its own banner. ([#1431](https://github.com/ch-leon/nrl-sim/issues/1431))

- **Scrums and restarts.** The pack binds low, the hooker sweeps a boot back and a quick tap goes from boot to hands into the first stride. On kick-offs and goal-line drop-outs the kicker faces downfield, drops the ball to the grass and strikes it on the bounce. On long punts the ball goes straight to the boot. [#1422](https://github.com/ch-leon/nrl-sim/issues/1422)

- **Keep the ball in sight.** Match calls, names and skills move together into open space around the play. On an interception, sparks appear on either side of the catcher so you can see the take. [#1574](https://github.com/ch-leon/nrl-sim/issues/1574)

- **Field equipment.** Team colours wrap the post pads and corner flags. Green ends and a pair of white panels make the ball easier to spot as it leaves the hands or the orange tee. [#1430](https://github.com/ch-leon/nrl-sim/issues/1430)

- **Different running styles.** Stockier runners drive forward with a tighter arm swing. Lean runners reach farther and lift the trailing boot higher. [#1408](https://github.com/ch-leon/nrl-sim/issues/1408)

- **Calling for the ball.** The intended receiver turns towards the dummy half and shows an open hand beside his head. As the pass arrives he brings both hands together for the catch. [#1419](https://github.com/ch-leon/nrl-sim/issues/1419)

- **Club grounds.** Look for the coach’s clipboard, the physio’s bag and the groundskeeper’s tools. Spot the gym and canteen by their new signs. Watch the squad board the bus in club colours, or zoom in on the flags by the grandstand. Reduced motion stills the flags, leaves and people. Tap to move the manager. ([#1429](https://github.com/ch-leon/nrl-sim/issues/1429))

- **Clear grounds and the ✉ inbox.** Nothing sits on the grounds now. The ✉ beside ⚙ opens News with "Needs you" on top, and turns into a red "✉ 1 TO ANSWER" pill while a decision waits; News is no longer a CLUB tile. When a decision would default on this week's advance, PLAY WEEK turns red ("ANSWER 1 FIRST ▸", with the decision's title) and one tap opens it, where "Take the default and advance" still plays the week. Events, missions, the mini mission on the go and finals are on SEASON, which wears a dot when one wants a look; the board and academy goals are at the top of SEASON ▸ Ladder. [#1378](https://github.com/ch-leon/nrl-sim/issues/1378)

- **Clearer player portraits.** Coach’s Pick sits beside Player on Recruit cards. Captain, kicker and unspent points sit beside the portrait in Lineup. The level-up stamp lands below the surname. Rival details follow changes to club colours. The developer preview keeps the same face through a signing or transfer while the shirt changes. [#1414](https://github.com/ch-leon/nrl-sim/issues/1414)

- **Compare squad portraits in a developer build.** Use `?portraitTrial=game` for the earlier portraits. Remove it to see the match faces in the squad list, cards and player details. Names, stats and card sizes stay in place. [#1413](https://github.com/ch-leon/nrl-sim/issues/1413)

- **Five tabs on the dock.** SQUAD (Players · Recruit), TRAINING (Drills · Kit bag, with the free weekly focus at the top), MATCHDAY (Lineup · Game plan · Plays), SEASON (Events · Fixtures · Ladder · History) and CLUB (Build first, then the money and the people). The grounds are home: tap the open tab again to go back. Guide, Settings and Save & quit are under ⚙, top right. Squad's ⋯ tray and the Plan and Plays dialogs are gone; Coach calls and the Playbook open from Game plan and Plays. Analytics: `tab_viewed` now names these five, `club` is the CLUB sheet and the grounds send none. [#1377](https://github.com/ch-leon/nrl-sim/issues/1377)

- **Card Week recovery and boosters.** Weekly recovery and Ice baths each show the three most tired players per pitch lane and count anyone else who recovered. Booster text stays clear of the fitness dot and the captain and kicker badge on phones. Lineup announces the booster fixture once. [#1470](https://github.com/ch-leon/nrl-sim/issues/1470)
- **Seven training drills.** Chase a loaded ute, ricochet a pass off the wall or skim a wheelie bin lid with a punt. Watch the squad strain to lift crates, run out of puff on the stairs, stand and nod along to Gaz’s replay and shiver in the ice baths. Each drill runs for 3.3 seconds. Skip opens the gains immediately. The same runners appear in training and matches. ([#1428](https://github.com/ch-leon/nrl-sim/issues/1428))

- **Recognise your squad at training.** Drill previews use each picked player’s hair, headgear, build and boots in your club strip. In Ice Baths, the tub hides their feet as they sink in. [#1428](https://github.com/ch-leon/nrl-sim/issues/1428)
- **Two weeks on the stairs.** In standard League, [pay the fitness guru $8,000](../specs/club-mini-missions.md#two-weeks-on-the-stairs) for Workhorse I and bench a young starter twice in three games for Workhorse II and up to six Stamina. Compare the XP he gives up with his next training award. Drills and point spending warn before cutting the bonus. [#1362](https://github.com/ch-leon/nrl-sim/issues/1362)
- **Player lists.** Squad, Recruit and other player screens use shared row, trait and menu components. [#1493](https://github.com/ch-leon/nrl-sim/issues/1493)

- **Android Back.** Close a dialog, a sheet or Office one at a time. During live play, Back brings up the pause menu. [#623](https://github.com/ch-leon/nrl-sim/issues/623)
- **Feel the tackle land.** Both players bend at the knees and dip their shoulders as a square one-on-one tackle closes. Their boots stay planted through the wrap. [#1410](https://github.com/ch-leon/nrl-sim/issues/1410)
- Match Lab keeps the play/pause button’s text node stable while playback syncs, and the replay check verifies the stopped tick, interpolation and picture ([#1525](https://github.com/ch-leon/nrl-sim/issues/1525)).

- Save imports reject sponsor renewal or Protein camp data labelled with a format older than v65, preserving the current career and its saved balances ([#1308](https://github.com/ch-leon/nrl-sim/pull/1308)).

- **Spot the squad around the grounds.** Look for the same hair, headgear and boots on the practice pitch and boarding the away bus. The tiny players also wear the club’s shirt pattern and socks. [#1429](https://github.com/ch-leon/nrl-sim/issues/1429)
- **See the ball go down.** The scorer reaches out from the last carry or catch, grounds the ball and tucks it back in before celebrating. You can see the grounding even beside the corner flag. [#1424](https://github.com/ch-leon/nrl-sim/issues/1424)
- **Watch the kick leave the boot.** The kicker drops the ball, plants and swings through. A grubber stays low. The goal kicker runs onto the tee and the ball leaves from that spot. [#1423](https://github.com/ch-leon/nrl-sim/issues/1423)
- **Spot the sidestep.** The runner plants, leans and pushes past the defender, keeps the ball tucked through the turn and settles on the last step. [#1408](https://github.com/ch-leon/nrl-sim/issues/1408)
- **Follow the play-the-ball.** The carrier looks down, lifts his hands clear and rakes the ball back with his boot. Dummy half cups the pickup and rises into the pass. [#1411](https://github.com/ch-leon/nrl-sim/issues/1411)
- **Watch the ball through contact.** The runner braces with the carrying arm, a strip goes to the defender and an offload leaves the hands while the tackle continues. Event labels move clear of the players. [#1421](https://github.com/ch-leon/nrl-sim/issues/1421)
- **Follow a high kick into the hands.** The receiver looks up, reaches and draws the ball to the chest. Two players can jump for the same kick. A dropped ball comes off open hands, and the trail clears as the ball comes down. ([#1423](https://github.com/ch-leon/nrl-sim/issues/1423))
- **Compare match art in a developer build.** Use `?artTrial=44` for the smaller drawing or `?artTrial=game` for the original players. Remove the option to restore the default 88 px artwork. [Instructions and replay](../plans/2026-12-chibi-art-and-animation.md#try-a-scheduled-league-match) · [#1515](https://github.com/ch-leon/nrl-sim/issues/1515)
- **Match Lab rendering comparison.** With the 88 px art trial selected, choose **Reuse frames and heads** under **Frame preparation** to test reusing a player’s face across poses. Scheduled fixtures and standalone finals now reuse heads within the existing memory allowance. [#1407](https://github.com/ch-leon/nrl-sim/issues/1407)
- **Live matches.** Ball carriers look for gaps between moving defenders. On the first three tackles the fullback holds closer to the middle, giving wide runners more room before cover arrives. [PR #1262](https://github.com/ch-leon/nrl-sim/pull/1262)
- Tabbing to a card finishes the deal. Weekly recovery summarises long lists, and booster labels say when they apply just once.

- **Big hits and steals.** The runner rocks back and throws out an arm on a big hit. Watch the empty hand follow the ball as a defender strips it and turns away.

- **Matchday cover.** Your club and rivals compare bench players and reserves together for the highest combined positional rating across the open starting spots. Available picked starters stay where you put them. Bench players win only when the combined ratings tie; they get no rating bonus ([#1333](https://github.com/ch-leon/nrl-sim/issues/1333)).

- Auto pick includes players who will recover by kickoff. Lineup marks them **Fit by kickoff** and counts them as fit.

- **Spot the halves and hookers.** Hookers drive low and halfbacks run upright with a shoulder turn. Moving a player into another position on your team sheet keeps their own running style. [#1408](https://github.com/ch-leon/nrl-sim/issues/1408)

- **Set for the tackle.** Defenders bend their knees over planted boots at the ruck and shift their weight as the ball clears. As the runner closes, watch the guard sink over the leading foot and lift an open hand.

- **Roguelite decks.** New Local and Academy careers remember their starting card catalogue. Loading an older career keeps its original pack, offers and library eligibility. [#1290](https://github.com/ch-leon/nrl-sim/issues/1290)

- **What’s new.** Returning players see the latest release notes once after an update. Settings lists every release. [#1186](https://github.com/ch-leon/nrl-sim/issues/1186)
- **Give me three games.** In standard League a young reserve can ask for three starts in four available games. The [first mini mission](../specs/club-mini-missions.md#give-me-three-games) shows the rating you give up, warns before a missed start ends the run and reveals a permanent increase to three stats and their ceilings. Save checks keep the original players and comparison slot linked to the reward. [#1358](https://github.com/ch-leon/nrl-sim/issues/1358)
- **Spot tired legs.** Watch tired runners drop their shoulders and shorten their arm swing. A spent player catches his breath with his hands on his knees. [#1419](https://github.com/ch-leon/nrl-sim/issues/1419)

- **Read the sidestep.** The runner drops a hip and pushes away. Watch the beaten defender reach, miss and pull his hands back.

- **Weekly mini mission tracker.** The [shared screens](../specs/club-mini-missions.md#decision-review-and-weekly-progress) show an offer’s cost, who needs to play and how many games remain. Swap previews the next count. A known walkover pauses League progress. Full time and both weekly summaries link to the saved log, which stays available after review. Card Week keeps the same pick waiting when you return to Last match. [#1357](https://github.com/ch-leon/nrl-sim/issues/1357)
- **Mini mission invitations.** The [decision rules](../specs/club-mini-missions.md) now keep an optional offer with its original card and players. Ordinary answers and timeouts close the offer. A failed save leaves the decision and club funds intact. [#1356](https://github.com/ch-leon/nrl-sim/issues/1356)
- **League team sheets.** The club keeps its last two regular-season starting nines, benches and captains. A trial, Cup game, final or walkover leaves those records alone. Card Week restarts a parked League match if its saved team sheet is incomplete. [Mini mission progress](../specs/club-mini-missions.md) uses the settled week and accounts for suspensions by games served. [#1355](https://github.com/ch-leon/nrl-sim/issues/1355)
- **Club mini missions.** Save version 64 makes room for [decision stories](../specs/club-mini-missions.md) in League and Card Week. Older careers start with an empty record. [#1353](https://github.com/ch-leon/nrl-sim/issues/1353)
- **Earn the jumper back.** After a missed curfew in standard League, [leave the youngster out, bench him, then start him](../specs/club-mini-missions.md#earn-the-jumper-back). The preview accounts for trips and recovery. If an injury pulls him off the bench, Swap suggests cover for the vacant spot. Compare his replacement’s match figures before picking the side. Keep his risky trait or trade it at the same level before advancing. Watch for his first Brick Wall tackle with a teammate. [#1361](https://github.com/ch-leon/nrl-sim/issues/1361)
- **Escape the tackle.** The ball carrier drives out as the tackler loses his grip. On an offload, watch the flick of the elbow and the other arm swing out for balance. [#1421](https://github.com/ch-leon/nrl-sim/issues/1421)
- **Make me a prop.** In standard League, [sign a rival forward](../specs/club-mini-missions.md#make-me-a-prop) and pick a starter to teach him. Start the recruit in the second row beside his teacher, then twice at prop in four available games. He earns full fit at prop and up to +4 each in Strength and Stamina. Swap, scouting and rival tactics use the rating he takes into the match. Advance warns before automatic spending cuts the reward. [#1360](https://github.com/ch-leon/nrl-sim/issues/1360)
- **A livelier crowd.** Look for caps, beanies and glasses in the stands. The fans clap and jump at different times, and you can still spot the hands on heads after a costly mistake.
- **Pass it on.** Choose a veteran, pupil and skill in standard League. [Two training weeks](../specs/club-mini-missions.md#pass-it-on) cost $3,000 and the pupil’s usual weekly XP. Traits names the teacher. Watch for the first credited offload, long kick or finish in commentary, the match report and the player’s Record. [#1359](https://github.com/ch-leon/nrl-sim/issues/1359)

- **Grounds startup.** Phaser skips creating the unused Pre FX render targets and shaders when the game starts in WebGL. [#1468](https://github.com/ch-leon/nrl-sim/issues/1468)

- **Rival recruitment.** The Guide explains how League rivals recruit at the start of a new season. The browser season report counts recorded signings at that point, including seasons with none. [#1507](https://github.com/ch-leon/nrl-sim/issues/1507)

- **Follow a pass.** The passer turns through the throw. The receiver reaches with both hands, bends at the elbows and tucks the ball while running. [#1409](https://github.com/ch-leon/nrl-sim/issues/1409)
- **Watch the hands.** A runner shows the ball for a dummy or pushes a defender away with the free hand. See an interceptor reach and turn, or a player scoop up a loose ball with both hands. [#1420](https://github.com/ch-leon/nrl-sim/issues/1420)

- **Watch the last line of defence.** Tap Replay for a try-saver, a hold over the line, a 40/20 or a field goal. See who gets under the ball when a runner crosses the line. The defending fans roar, the same bloke can save another and every so often the hill chips in. In the last minute the scoreboard tells you what would draw level or take the lead, including the five-point bonus try. [PR #1284](https://github.com/ch-leon/nrl-sim/pull/1284)

- **Goal-line defence and the last tackle.** Watch for a fullback clipping the runner’s heels, a pack holding the ball up, or the crowd rising when the defence faces another set inside 20 m. The five-eighth and fullback can take the last kick. A well-chased grubber can force a drop-out. Look for more 40/20s and sin bins too.
- **Career completion.** The first Champions Series win celebrates your result and saves a permanent score to History and the save slot. Keep Playing continues the club from the next week. An earlier finish earns the most points, with smaller bonuses for a sweep, titles, individual honours and difficulty. [Rules](../specs/career-competitions.md#career-completion-and-score) · [PR #1286](https://github.com/ch-leon/nrl-sim/pull/1286) · [Scoring](../specs/career-competitions.md#champions-series)


- **Grand Final Week on a small screen.** See what’s free before starting. Friday’s play leads the playbook on Saturday, the trophy sits clear of the score and the new club gets a quiet moment before the first decision. [#1328](https://github.com/ch-leon/nrl-sim/issues/1328) · [Demo](../specs/demo-prologue.md)

- **Your first day in Local.** Pick a real facility and sign a player in either order. The game saves each choice before it offers the one-off unlock. When the draw brings the Reapers back, Mick remembers how you left. Available behind the commercial switch with the test store. [#1327](https://github.com/ch-leon/nrl-sim/issues/1327) · [Demo](../specs/demo-prologue.md)

- **Contest a high kick.** The chaser leads with a shoulder while the receiver lifts a knee. Both reach with open hands and bend their legs as they land.

- **Saturday under lights.** Coach a live Nines Grand Final with the Reapers side you picked. Make the calls at full speed, get Mick’s read at half-time and take his phone call after the board’s verdict. [#1326](https://github.com/ch-leon/nrl-sim/issues/1326)

- **The Reapers week** takes you from a breakfast radio spat to a named Grand Final nine. Explore the grounds, check the squad or open the playbook between decisions. [#1325](https://github.com/ch-leon/nrl-sim/issues/1325)
- **Grand Final Week** opens on the commercial title. Monday’s radio decision saves outside the three career slots. Owners can go straight to a new club. [#1323](https://github.com/ch-leon/nrl-sim/issues/1323)
- **See the next tackler arrive.** Each extra defender settles into the tackle as their grip closes. The low tackler dips under the first and the far defender leans out to keep the carrier in view. [#1421](https://github.com/ch-leon/nrl-sim/issues/1421)

- **Support runners.** The match engine finds the two nearest eligible runners in one pass. It keeps field order on ties and still prefers the fullback for a called offload. [#1242](https://github.com/ch-leon/nrl-sim/issues/1242)

- **Defensive retreat.** The match engine only checks players on the side that has to retreat. It skips a second marker lookup outside handover rucks. [#1242](https://github.com/ch-leon/nrl-sim/issues/1242)

- **App updates.** iPhone and Android players can update from a small banner or choose Later to skip that version. [#1187](https://github.com/ch-leon/nrl-sim/issues/1187)

- **Career path.** Club opens the route from Local through Championship and Premier to the Champions Series. League shows permanent access, the next step, title rewards and Series progress. Season Review points to the annual choice, and the finished path opens the first Series banner in History. [Rules](../specs/career-competitions.md#following-the-career-path) · [PR #1346](https://github.com/ch-leon/nrl-sim/pull/1346)

- **Saved live matches.** Resume opens at the saved score, clock and speed. Match stats and the iOS Live Activity are current, and banners, audio and replays begin with new play. [#1463](https://github.com/ch-leon/nrl-sim/issues/1463)

- **Celebrate the try.** The scorer can pump a fist twice, point, hop with an open hand or slide on both knees and get back up.

- **Match recovery.** If Skip fails, you can keep watching or save and exit.
  A failed simulation stops its week before the game can save a missing result.
  Other queued matches can still finish ([#1232](https://github.com/ch-leon/nrl-sim/issues/1232)).

- **Half-time tactics.** On small phones with Large text, the defence names stay in view when the summary and a long attack name both wrap. [#1263](https://github.com/ch-leon/nrl-sim/issues/1263)

- **Portrait study.** Open **Chibi lineup** in the art lab and expand **Compare squad and card portraits**. See the same six faces in squad rows, on cards and on the pitch. Career portraits stay as they are. [#1413](https://github.com/ch-leon/nrl-sim/issues/1413)
- **Art lab.** In `/#artlab`, choose [Chibi lineup](../specs/match-art-prototype.md#study-06-chibi-lineup) to compare four ball carriers with the released players at match size and up close. The study leaves career and match art unchanged. [#1400](https://github.com/ch-leon/nrl-sim/issues/1400)

- **Finance.** The money tile, Board and weekly summary skip an unused forecast. Opening Finance still shows the weekly net and projections. [#1244](https://github.com/ch-leon/nrl-sim/issues/1244)

- **Watch the flag.** The touch judge carries the flag in stride and lifts or waves it at conversions. Both touch judges and the referee now share the players’ style. Spot the referee’s whistle and watch the arm circle for six again.
- **Back to the bench.** Watch players jog off in their own kit and take their seats. Follow the same hair and shirt numbers from the field to the bench. [#1430](https://github.com/ch-leon/nrl-sim/issues/1430)

- **Match processing.** Skip and simulated player matches in the browser's multi-week checks reuse one worker. Rival rounds keep their own worker. The regular Play Week button still advances one week. [#1242](https://github.com/ch-leon/nrl-sim/issues/1242)

- **Smaller web download.** Background matches, Skip and try replays share the game's match engine, including when playing offline. [#1265](https://github.com/ch-leon/nrl-sim/issues/1265)

- **Club decisions.** The offside replay has a one-fixture suspension risk, and karaoke gives
  the player who went out a News payoff. Camps and mentoring award training XP. The star
  asks for a cash bonus, and rival offers show the inherited contract and lineup fit. Paid
  choices recheck cash and availability. Storm refunds close by kickoff, and sponsor calls
  name the partner and the incident. [Club decisions spec](../specs/club-decisions.md) · [PR #1221](https://github.com/ch-leon/nrl-sim/pull/1221)

- **Save slot ownership.** If another tab replaces or deletes your career, the old tab stops saving to that slot. You can still start a new club there after deleting one. [Save validation](../specs/save-validation.md#historical-rules-and-persistence) · [#1233](https://github.com/ch-leon/nrl-sim/issues/1233)
- **League save checks.** A current League save gets one input validation pass on admission, with the same checks for damage, required repairs and weeks in progress. [#1435](https://github.com/ch-leon/nrl-sim/issues/1435)
- **League choice.** The chooser prepares the career snapshot once for all three previews and checks the current career again when you confirm. [#1476](https://github.com/ch-leon/nrl-sim/issues/1476)
- **Delete confirmation.** The two-tap Delete action is bound to the save shown on screen. If its career, metadata or parked match changes before confirmation finishes, deletion is cancelled and the slot is refreshed. [Save storage](../specs/commercial-saves.md#delete-confirmation) · [#1247](https://github.com/ch-leon/nrl-sim/issues/1247) · [PR #1254](https://github.com/ch-leon/nrl-sim/pull/1254)

- **Opening a career in two tabs.** If a career is already open, the second tab stays on the title screen. Close the first tab and retry, or play another career. This works in browsers with Web Locks when both tabs have the update. [Save storage](../specs/commercial-saves.md#same-slot-browser-coordination-1256) · [#1256](https://github.com/ch-leon/nrl-sim/issues/1256)

- **Finals and season end.** First on the regular-season ladder gets a minor premiership celebration and a shield in History. Standard League also unlocks Gold Laces in the Kit Bag, worth one Snag a week while worn by a fit player at the club. Finals get their own full-time reveal and grounds payout. The season review shows both honours and season stats before you choose your league for next year. Play Week starts each scheduled club match. Skip is available after kick-off.
- **Player deals.** A club notice waiting behind a player page leaves the contract and role switches reachable on a short phone. The notice appears when you return to the squad. [#1510](https://github.com/ch-leon/nrl-sim/issues/1510)
- **Player page navigation.** Leaving Squad now closes the player details you opened there. Back still takes you to the squad list. [#1235](https://github.com/ch-leon/nrl-sim/issues/1235)
- **Player deals at Larger text.** On short phone screens, Deal scrolls when several action explanations need room. You can read the contract and the explanations and reach the buttons. [#1459](https://github.com/ch-leon/nrl-sim/issues/1459)

- **Kick-off and drop-out choices (11 Dec 2026).** Watched matches wait for your team to pick Short Left, Short Right, Long Left, Long Middle or Long Right. The three nearest available teammates chase a short kick and contest the catch. The choice is saved with the match. [Restart rules](../specs/coach-calls.md#11-kick-off-calls-397) · [PR #1224](https://github.com/ch-leon/nrl-sim/pull/1224)

- **Saving in the background.** Switching apps and then closing the page skips a second save if nothing has changed. Any edits between the two events still save. [#1249](https://github.com/ch-leon/nrl-sim/issues/1249)

- **One-week event registration.** Skills Camp opens in Week 4, Big Mick’s Break the Line in Week 5, Open Cup in Week 6 and Mick’s Invitational in Week 13. For the two contests, choose a squad card and tap Confirm. [Event rules](../specs/individual-challenges.md#event-discovery-and-reminders)
- **Analytics on, privacy page, prod address (11 Dec 2026).** The anonymous analytics now has its PostHog EU project ("Big Coach - Rugby League") and the token is in the repo secrets, so the dev site, the prod site, the github.io play-test, the test APK and the Play Store bundle all send the same short list of anonymous events. Every event is tagged with where it came from (`app_env`: prod, dev, pages, android-test, android-play), so real players can be told from testing. Developer settings overrides, the match lab and automated runs still send nothing. There is a plain-English privacy page (`/privacy`, a **draft for Leon's review**; privacy contact support@straightcooked.com) and a "Privacy policy" link in Settings. The apps have no analytics opt-out switch yet (the web build respects Do Not Track). Prod's own address is https://play.straightcooked.com (live once the first release tag is pushed). [docs/deployment.md](../deployment.md) · [#450](https://github.com/ch-leon/nrl-sim/issues/450) · [#455](https://github.com/ch-leon/nrl-sim/issues/455)
- **Error reports for failed saves and loads.** When a save cannot be written (storage full or blocked) or an existing save cannot be read, the game now sends one fixed code to PostHog Error Tracking, never the message or anything from the save, at most once per kind per visit. Errors on the title and slot screens are reported before a career is chosen. Dev testers can check the pipeline with `?analytics-probe=handled`. The player's messages and saves are unchanged. [docs/qa/posthog-error-reporting.md](../qa/posthog-error-reporting.md) · [#1663](https://github.com/ch-leon/nrl-sim/issues/1663)
- **Coaching and unlock analytics.** Big Coach counts a new career’s first kick-off, first tactical payoff, second fixture and later return. Fixture results distinguish watched matches, skips, simulations and walkovers. The demo and checkout report when a coach reaches the offer and what happens after Buy. [PostHog dashboard guide](coach-analytics.md) · [#1230](https://github.com/ch-leon/nrl-sim/issues/1230)
- **Failed import rollback.** A failed import won't roll an older career over a different valid career that appeared during the write. If the parked match record cannot be checked, the game reports a save conflict and stops autosaving until reload. [Save storage](../specs/commercial-saves.md#verified-replacement-rollback-1243) · [#1243](https://github.com/ch-leon/nrl-sim/issues/1243) · [PR #1257](https://github.com/ch-leon/nrl-sim/pull/1257)

- **Champions Series.** Win Premier with Card Week off and confirm Premier again to face its strongest rival next preseason. Play home in Week 1, away in Week 3 and home in Week 4 if needed. Usual played-trial payments arrive in Weeks 1 and 4. Two wins earn a permanent banner in History. [#581](https://github.com/ch-leon/nrl-sim/issues/581) · [Rules](../specs/career-competitions.md#champions-series) · [PR #1223](https://github.com/ch-leon/nrl-sim/pull/1223)
- **60m field, more tries.** Matches are now played on a 60m field (it was 80m), and the
  footy's flowing: about 3 tries and 15 points a match between even sides, up from under 2
  and 10. It still looks like a whole paddock: the 10, 20, 30, 40 and halfway lines are
  squeezed up, 6m apart, and the 40/20 is back on (kick it from behind your 40, find touch
  inside their 20). A ball that goes dead restarts on the 20. Developer settings ›
  Experiments still offers 100m and 80m; a browser that picked 100m keeps it.
- **Find players with stat points.** The numbered Squad badge fits inside the tab and counts players who can spend points. Pitch, Cards and List mark each of those players, and **Stat points** shows them together. [Week-start spec](../specs/week-start.md#changes)
- **Chasing late.** A side behind in the last 90 seconds now throws the kitchen sink at it:
  the halves chip and chase from anywhere, the forwards look for the offload, the ball goes
  wide, the kick-off goes short, and they tap and run rather than take a two that won't
  catch them. The commentary tells you when someone's chasing. Your side does it too,
  unless you have a call on, which always wins.

- **More room for Squad cards.** Squad and Recruit now use the same player card sizing, with
  compact cards on landscape phones. Player cards label the overall rating, and five-eighth is
  abbreviated to `5/8`.
- **Squad and Recruit menus.** Sort and More stay on screen when you resize. Escape returns focus to the button, and changing tabs closes the menu. [#1252](https://github.com/ch-leon/nrl-sim/issues/1252)

- **Ball-watching.** When the ball goes to his man, a low footy IQ or tired
  defender in the line can be caught watching the pass: he drifts in toward where it came
  from, off his man; his mates still think he has his man, and he can't make a tackle
  until he wakes up. The carrier runs straight at
  the hole; get level with him there and BALL WATCHING! goes up over him and the commentator
  names him. To watch a match without it, turn it off in the lab (`#lab?knobs=lapse.on:0`).
  ([#1208](https://github.com/ch-leon/nrl-sim/pull/1208), [spec](../specs/1203-ball-watching.md))

- **Contract expiry warning at season change.** Before you confirm a new league season, see who will leave when their deals end and how many players will stay under contract. Open Contracts to renew players and keep their development, or continue and let their deals lapse. [Playtest report](https://github.com/ch-leon/nrl-sim/issues/1217)
- **Full-time clock.** Skip shows the time at the final whistle, including matches that end in golden point. [#1464](https://github.com/ch-leon/nrl-sim/issues/1464)

- **Golden point in every league round.** A league match level at full time now plays four
  minutes of golden point, next score wins, as finals already did. Still level after that, it's
  a draw and a point each. Rival-v-rival league results settle level scores the same way, so
  draws are rare right across the ladder. Trials can still end level, and only finals carry
  the FINAL tag.

- **Full-time ladder fixes.** Read the score for three seconds before the ladder appears. Large ladder moves show the finals cutoff only where it belongs, and screen readers get the standings in rank order. Round-based matches open on the previous round’s settled standings, including after Resume. [PR #1197](https://github.com/ch-leon/nrl-sim/pull/1197)
- **Finals cutoff maintenance.** Conventional finals seeding, History and both ladders share one top-eight rule. League ladders use the finals size published for their season. [#1471](https://github.com/ch-leon/nrl-sim/issues/1471)
- **Title save slots.** The title reads each career once to display its details, rank and Continue button. Continue, Delete, Import and New club check the current save again. [#1248](https://github.com/ch-leon/nrl-sim/issues/1248) · [Title layout](../specs/ui-supercooked.md#app-phase-5) · [PR #1261](https://github.com/ch-leon/nrl-sim/pull/1261)
- **Signing from Recruit Cards.** The signing and Undo are ready as soon as you tap **Sign**. Leave Recruit or reload during the animation and the recruit is already in your squad. [#1439](https://github.com/ch-leon/nrl-sim/issues/1439)
- **Recruit redesign.** Recruit opens on Cards, in Upgrades: the players you can sign today
  who would start, biggest gain first, with Coach's pick on the best. Can sign and All sit
  beside it with their counts, under a two-row header with cap room and squad gauges. Every
  card says where he fits ("Starts: +7 on Brady at CE", "Depth: 4th prop"), and the fee and
  wage are labelled. Picking a card swaps the dock for a sign bar; signing stamps the card,
  counts the cash down and flies it into the Squad tab, with Undo. Out-of-reach players in
  All say how far off they are. List view remains available. Injured, suspended and away
  prospects stay discoverable, and the fit line explains why they cannot start today.
  ([PR #1199](https://github.com/ch-leon/nrl-sim/pull/1199), [#1246](https://github.com/ch-leon/nrl-sim/issues/1246), [#1255](https://github.com/ch-leon/nrl-sim/pull/1255), [spec](../specs/recruit-redesign.md))

- **Guide.** If you leave while the Guide is loading, it stays closed. You can reopen it from Office. ([PR #1251](https://github.com/ch-leon/nrl-sim/pull/1251), [issue #1245](https://github.com/ch-leon/nrl-sim/issues/1245))

- **Clearer player development.** Stats shows the player’s level, XP and how to earn a stat point. The weekly summary links level-ups with rating changes or points to spend, and the in-game Guide explains the current XP and training rules. [PR #1191](https://github.com/ch-leon/nrl-sim/pull/1191)

- **Full-time ladder.** Full time shows your club's League ladder move beside the result on a landscape
  phone, with movement tags and a cue when you cross the finals line. Narrow screens
  keep the ladder chip, and reduced motion fades in the settled standings.
  [PR #1196](https://github.com/ch-leon/nrl-sim/pull/1196) · [spec](../specs/full-time-ladder.md)

- Standard League careers show the weekly payout on the grounds. Buildings pay
  Protein, Electrolytes and Snags into the resource strip, net cash counts there,
  and level-ups fly to Squad. Level points are banked by default and the Squad tab
  shows how many are waiting. Card Week keeps its weekly summary and spends
  points by training focus by default. Week Start gives each payout more time,
  counts cash after resources settle, and holds club notices and panels until
  the receipt closes.
  ([PR #1190](https://github.com/ch-leon/nrl-sim/pull/1190), [spec](../specs/week-start.md))

- Weekly payouts, gear wear-in and sponsor sit-downs now share a standalone rule
  for which League slot came later. [#1472](https://github.com/ch-leon/nrl-sim/issues/1472)

- **League title rewards.** League cards preview Old Bluey's Scrum Cap, the Milk-Crate Pennant and the Big Tin Lid. Championship winners hang their pennant at the club entrance. Premier winners see their trophy under the home scoreboard and in History. [League title rewards #954](https://github.com/ch-leon/nrl-sim/issues/954)

- **Permanent player looks.** Fixed League Career players get the same face across new careers, with more hair colours, face shapes, brow and nose details, and cosmetic scrum caps, ear tape and cloth headbands. Players already in a save keep their faces. [PR #1183](https://github.com/ch-leon/nrl-sim/pull/1183)

- **Grounds startup.** The grass around the club looks the same and takes less time to draw. [#1479](https://github.com/ch-leon/nrl-sim/issues/1479)

- **Grounds pathing.** The club reuses its walking grid while facilities stay in the same spots. Building, moving and removing facilities still update where the manager and club visitors can walk. [#1405](https://github.com/ch-leon/nrl-sim/issues/1405)

- **Facility placement and Undo.** The grounds and Undo share the same site validation and demolition rules. [#1477](https://github.com/ch-leon/nrl-sim/issues/1477)

- **Club grounds controls.** A plus marks each empty facility plot, and a grandstand icon opens stadium upgrades. [Club grounds](../../src/scenes/GroundsScene.ts)

- **Match weeks at the club.** Home crowds follow the gate forecast. For away fixtures, the team boards the bus at the gate. Home finals bring the opposition out to warm up under lights. [Club match weeks](../../src/world/groundsMatchWeek.ts)

- The triangular floodlight beams have been removed from dusk and night matches. [Stadium lighting](../../src/fx/atmosphere.ts)

- Fresh matches start at **1× speed**, and a parked match resumes at its selected speed. Coach and the playback controls sit in the bottom corners. The commentary strip and match log have been removed. [Match layout](../specs/ui-supercooked.md#match-phase-2)

- The **scoreboard and clock** sit in the top-left corner with the tackle count aligned directly below, leaving more of the pitch in view. [Match layout](../specs/ui-supercooked.md#match-phase-2)

- **Scrum exits.** On retained or stolen feeds, the winning halfback passes immediately to an available back on an ordinary exit. The Rambo is a deliberate carry, and a clean Long Ball goes wide before the pack closes. [PR #1195](https://github.com/ch-leon/nrl-sim/pull/1195)

- **More detailed player portraits.** Player portraits use a higher-resolution pixel canvas with rounded jaw contours, cheek and nose shading, and different mouths tied to player ID. The Squad Cards view gives the artwork more room. [PR #1179](https://github.com/ch-leon/nrl-sim/pull/1179)

- **Big Mick head-to-head.** Pick a carry or tackle in each Showground and Invitational clash. The game reveals both moves before the full-width replay and explains how the points were scored. The first clash opens a guide to the counters, and the info button brings it back. [Event rules](../specs/individual-challenges.md)

- **League Career history.** Each completed season shows the league you played in and the cash prize recorded for a title. [Career overview #578](https://github.com/ch-leon/nrl-sim/issues/578)

- **Set plays and open-play moves on the pitch.** During a set play, the ball runner, next receiver and decoys have different foot markings. The pass leaves a trail when it comes out. Fends mark the contact, steps show the actual cut, and clean breaks open a gap in the defensive line. [Match watchability](https://github.com/ch-leon/nrl-sim/issues/1175)

- **Player portraits.** Cards and matches use the same face for each player, with different jaws, beards, moustaches and stubble. The face follows the player if he changes clubs, and the player page gives it more room where the layout allows. [PR #1173](https://github.com/ch-leon/nrl-sim/pull/1173)

- **Club grounds.** Removed the floating Fit grounds button to clear the landscape view. [Grounds camera](../../src/scenes/GroundsScene.ts)

- **Card Week and scholarship recruits.** Australian League careers use familiar players for generated cards, rival replacements and emergency scholarships. Saved card offers hold their player until the offer is used or removed. [Special recruits](../status/2026-12-special-recruits.md)

- **Developer settings hidden for testers.** Settings no longer lists Developer settings by default. Tap the **BIG COACH** logo on the title's save slots five times within about 2 seconds: a toast says "Developer settings unlocked" and the entry stays in Settings on that device until **Hide developer settings** on the page. Hiding or showing changes no setting; `?labs=1` and a playtest career still show it, and `VITE_DEV_SETTINGS=0` still hides it. [Finding it](../specs/developer-settings.md#finding-it)

- **Training Drill animations.** Tap **Run drill** to watch the players you picked do any of the seven drills in club kit. Each scene takes about two seconds, with **Skip** and instant results under reduced motion. On short landscape phones the scene gets its own backdrop above the dock and any waiting notice, and the player names show in full in a wrapping row that follows the Normal, Large and Larger text setting. [PR #1145](https://github.com/ch-leon/nrl-sim/pull/1145)

- **Familiar players keep arriving.** Annual Academy prospects, unsigned market top-ups, Send the Scouts and the Bush Bus draw from fixed profiles in Australian League careers. Facilities and reputation still control the quality of each intake. [Later recruitment evidence](../status/2026-12-later-recruit-intakes.md)

- **Familiar players in every new League career.** Your Local captain and rival regulars stay recognisable, while the other opening squads and Recruit lists vary from save to save. Players bring the same entry attributes and potential wherever they start. [#1150](https://github.com/ch-leon/nrl-sim/issues/1150)

- **Fixed player catalogue.** The first edition stores familiar rivals, club regulars, opening squad candidates and memorable specialists with permanent entry attributes. The roster draw will put this stock into new careers. [#1149](https://github.com/ch-leon/nrl-sim/issues/1149)

- **One League world.** New Game starts on Club setup with editable names and kit colours, then goes to difficulty and starting options. Every new club joins the Australian competition. Proximity derbies have been retired, and Dummy-Half Pizza opens after three played league or finals wins. Big Mick's authored challenge is still available. [#1148](https://github.com/ch-leon/nrl-sim/issues/1148)

- **Faster week advances.** The club dock refreshes once per frame during a multi-week advance. Week progress and Stop are available as soon as the run starts. [#949](https://github.com/ch-leon/nrl-sim/issues/949) The browser gets a chance to respond before match work and before the last week closes. The same week stays held until it settles.

- **80m field by default.** Matches are played on an 80m field (it was 100m). Developer settings › Experiments still offers 100m and 60m; a browser that had chosen 80m or 60m keeps it. No balance numbers changed.
- **Recruit.** Switch between the Shortlist and All free agents above the list. Position filters keep the current view, and Recruit shows when the Scout Office opens in Build. [PR #1091](https://github.com/ch-leon/nrl-sim/pull/1091)
- **Card Week motion.** Cards deal, turn and move into the hand or onto a player. Upgrades, staff cards and fatigue recovery get their own effects. Tap to skip a reveal. Reduced motion uses fades. [PR #1138](https://github.com/ch-leon/nrl-sim/pull/1138)
- **Card Week.** Pick a player on the Squad pitch and check the effect before playing a card. Review a recruit’s fee, contract and lineup spot before signing, and see each player’s fatigue cost before a Cup tie. [PR #1136](https://github.com/ch-leon/nrl-sim/pull/1136)

- **Card Week tray.** Club and Squad keep picks and your five-card hand above the dock. Open In play to use opening cards, see active cards and staff supply, check strikes or read card history. [Cards UI spec](../specs/ui-cards.md#7-card-week)

- **Card Week picks.** Match, Starter and Decree picks open full screen. Tap a card to choose it, then use the action bar to Take, Upgrade, Adopt or Play now. Switch between waiting picks from the same screen. [PR #1127](https://github.com/ch-leon/nrl-sim/pull/1127)

- **Card Week.** Picks, the hand, active cards and opening cards use the shared card faces. Player cards show the player’s name and a frame that follows his stars. History still names the card, and signing fees follow the original draw. [PR #1120](https://github.com/ch-leon/nrl-sim/pull/1120)

- **Shared card parts.** Card Week and the management sim share a face, mini card, back and price badge. Player frames follow the star bands, with a Gold holo at five stars. [PR #1118](https://github.com/ch-leon/nrl-sim/pull/1118)

- **Sponsor Board shortcuts.** In a League career with Card Week off, the grounds card opens Sponsors. If the board is missing, Sponsors opens the Club category in Build. Select **Manage sign** on a signed sponsor to reach **Take sign down**. [PR #1086](https://github.com/ch-leon/nrl-sim/pull/1086)
- **Club grounds and stadium.** The squad trains on the pitch and visits facilities around it. Build or move a facility to one of sixteen plots, with room for future additions. Tap the home stadium to preview its next tier and buy it. Existing careers keep their best copy of each facility, including the Grandstand level. The club gets back the recorded build and upgrade spend on duplicate facilities.
- **Build Cards.** Build opens in Cards, with List one tap away, and remembers your pick on this device. Cards show what each facility makes and which drills it opens. Pick a card, then tap **Place it** to choose a plot. [PR #1134](https://github.com/ch-leon/nrl-sim/pull/1134), Cards by default in [PR #1142](https://github.com/ch-leon/nrl-sim/pull/1142)
- **Squad Cards.** Squad opens in Cards and remembers your choice of Pitch, Cards or List on this device. Cards show each player's fitness, place in the side and weekly fatigue in Card Week. Tap a card to open his player page. [PR #1143](https://github.com/ch-leon/nrl-sim/pull/1143)
- **Last match after full time.** When a Card Week pick is waiting, **Pick cards** opens the last match's player stats, current fatigue, cards in play and season strikes. Open the pick from there or choose **Later** to return to the club. [PR #1132](https://github.com/ch-leon/nrl-sim/pull/1132)

- **Card Week opening.** Turn the founding pack one card at a time or skip to the priced pack list. Bring up to three discoveries from your library and check the club’s salary cap before confirming. [PR #1131](https://github.com/ch-leon/nrl-sim/pull/1131)

- **Recruit Cards.** Recruit opens in List by default and remembers your choice of Cards or List on this device. Pick a card to see the fee and cap hit, open his player page, or sign with Undo. [PR #1124](https://github.com/ch-leon/nrl-sim/pull/1124)

- **The Long Lunch in Sponsors.** Office ▸ Sponsors shows how to earn a lunch invitation. When one arrives, the sponsor’s row shows the deadline and opens the offer directly. The Missions screen lists the businesses that can ask and what they need. [#1085](https://github.com/ch-leon/nrl-sim/pull/1085)

- **Decisions and player traits as cards.** Tap a choice to answer, with its price, sure effects, risk and default in view. On the player page, Traits shows the headline trait, level pips and what to look for on the pitch. [#1122](https://github.com/ch-leon/nrl-sim/pull/1122)
- **Staff and Playbook cards.** Pick a Staff card to see the appointment fee and wage, then hire or release from the bar. In the Playbook, pick a play to see who it needs and buy it or take it into the match. [PR #1121](https://github.com/ch-leon/nrl-sim/pull/1121)
- **Missions and outreach days as cards.** Pick a card to see its terms and why it might have to wait. Send someone from the Missions bar or book a day from the Supporters bar. [PR #1130](https://github.com/ch-leon/nrl-sim/pull/1130)
- **Missions and Supporters stay tappable under notices.** When queued club notices appear, the sheets leave room for their Send and Book day actions. The notices remain tappable, and the space returns when they are dismissed. [#1504](https://github.com/ch-leon/nrl-sim/issues/1504)

- **Plan the school visit before booking outreach.** The booking preview shows when Show and Tell can turn up, its separate Snags price and the bank left after outreach. Missions shows whether the Canteen is in place and the balance on Snags-priced offers. [#1070](https://github.com/ch-leon/nrl-sim/issues/1070).

- **Player skills and gear.** A picture sits beside each of the four stats for a player’s position. The captain keeps his C and gains a gold star. All nine Kit bag items have their own drawings, from the grey outline before you earn an item to the badge on its wearer. [#1427](https://github.com/ch-leon/nrl-sim/issues/1427)

- **Drills and Kit bag use cards.** Drills show the building, gain and price, with each player's change under the cards. Kit bag shows what gear does, who wears it and where to earn it. Pick the players and review the price and gains before running a drill. Kit bag asks before changing gear. [PR #1123](https://github.com/ch-leon/nrl-sim/pull/1123)

- **Sponsors as cards.** Browse all eight sponsors, with their pay, perks and gear on the cards. Pick one to see the next sit-down and its Snags price, or manage a sign that’s already up. [PR #1119](https://github.com/ch-leon/nrl-sim/pull/1119)

- **Club loop: outreach receipts.** After booking an outreach day, the Supporters footer shows the confirmed supporter gain and when the club can book again. The balance preview appears only for a day the coach can book. [PR #1092](https://github.com/ch-leon/nrl-sim/pull/1092)

- **Career save encoding.** Changed League saves reuse the bytes already prepared for comparison, without changing the save format or match checkpoint rules. [#949](https://github.com/ch-leon/nrl-sim/issues/949).

- **Pitch roles.** Open Roles on the Pitch to appoint a starter as captain or goal-kicker, or choose Automatic to restore the default. ([PR](https://github.com/ch-leon/nrl-sim/pull/1089))

- **Empty reserves list.** In Squad ▸ Pitch, the Reserves tab explains why nobody is listed when the whole squad is already in the nine or on the bench, and points to Recruit. [#1078](https://github.com/ch-leon/nrl-sim/issues/1078)

- **Mission offers in News and Events.** The Club Events card and the top of View all show open missions and their deadlines. Choose Open mission from Events or the matching News notice to see that offer. [PR #1090](https://github.com/ch-leon/nrl-sim/pull/1090)

- **Finance and Contracts from Week 1.** Both tiles open from Office, and the club balance is labelled Finance. The first home game and round 12 still bring reminders to check the books and review player deals.

- **Club loop gear: Nan's Scarf.** In a League career with Card Week off, the first Show and Tell that comes back (not called home) while the club doesn't own Nan's Scarf brings it home, in the same save as the player's return, with its own News line and toast. The offer card and the confirm name the scarf and what it does until the club owns it; after that a Show and Tell brings its supporters alone. The Missions receipt says "and Nan's Scarf". Worn by a player who is fit and at the club, it adds 2 Snags a week as its own line in the week's club income (Supporters ▸ "Each week"). It pays nothing in the kit bag, before it has worn in, or while the wearer is injured, away at a camp, contest or mission, or gone. A Show and Tell back before this landed brought nothing; the next one brings it. The Kit bag no longer says "Not yet" for anything. No new save format, no dice, and no match changes. Spec: `docs/specs/club-loop-stage-4.md`. [#1013](https://github.com/ch-leon/nrl-sim/issues/1013)

- **Club loop: Show and Tell.** In a League career with Card Week off, the week after an outreach day the local primary asks for a first-grader. The job turns up under Squad ▸ ⋯ ▸ Missions and stays three weeks. One of the club's best nine goes for one week, misses that week's match and earns no XP for it. It costs 45 Snags, and when he is back the club has 90 more supporters, by the same rule as an outreach day: any milestone the new count reaches is marked and its Snags paid in the same week, with its own News line. The confirm shows the count before and after and any milestone it reaches. With no minimum squad, a thin squad can still send someone and play short. It needs a placed Canteen, never turns up at random, and not at 3,300 supporters. Called home early, he brings nothing and the Snags stay spent. No new save format, no dice, and no match changes. Specs: `docs/specs/club-loop-stage-2.md` (Show and Tell) and `docs/specs/club-loop-stage-3a.md`. [#1001](https://github.com/ch-leon/nrl-sim/issues/1001)

- **Club loop gear.** Select **View gear** on the Show and Tell receipt that awarded Nan’s Scarf to open its wearer picker in the Kit bag. The player’s Stats tab labels the button **Change gear**. [PR #1088](https://github.com/ch-leon/nrl-sim/pull/1088)

- **A small squad to start, and no minimum squad.** A new Local League career begins with 10 players (a star and nine first-graders) instead of 20, so there is less to learn on day one; the tour's sign-a-player step takes you to 11. The game no longer insists on a number of players. You can release or sell down as far as you like, nothing is signed for you when contracts run out, and the Academy no longer adds emergency scholarship players. A club with fewer than nine fit players still plays: each missing place is a man down for the whole match (the same as a sin-bin that never ends), and a bench with nobody on it is just empty. Only a club with nobody fit at all forfeits. Missions and Skills Camp are no longer refused for leaving the club short of cover. Rivals keep their 20-player squads and are still topped up so they stay playable. Existing saves keep their players; Classic careers and the Academy Club start are unchanged.
- **Club loop: take a sponsor's sign down.** In a League career with Card Week off, pick a signed sponsor on Office ▸ Sponsors and TAKE SIGN DOWN stands in for SIT DOWN. A confirm, with Cancel, says what stops, what stays and what happens to the space. It is free, any week, with no cooldown. The sponsor's cash and perk stop at once, and a signed sponsor waiting without a space goes up in its place. Gear it handed over stays in the kit bag, its unlock stays done and a Long Lunch already had stays had. It can be courted again from an empty bar, and signing it again hands over no second item. News and a toast say the sign is down. So Sheds FM no longer holds a level-1 space for good. No save change and no new numbers. [#1062](https://github.com/ch-leon/nrl-sim/issues/1062).

- **Club loop gear: two sponsors hand over gear.** In a League career with Card Week off, signing Studs & Duds Sports puts Sports Store Specials in the kit bag, and signing Crackin' Backs Physio puts Industrial Strapping Tape there on top of its cheaper Ice baths. Each sponsor's row on Office ▸ Sponsors shows the item and what it does before anyone signs, and the confirm for the last sit-down shows it again; the item arrives once, in the same save as the signing, with a toast and a News line. The club keeps it if the sign later loses its space on the board. A career that had already signed either sponsor finds the item waiting the next time it is opened, with a News line. The Kit bag names the two sponsors and no longer says "Not yet" for them. Nothing here is inside a match, and no dice move.

- **Club loop: The Long Lunch.** In a League career with Card Week off, a sponsor with a longer bar (Crackin' Backs Physio, Studs & Duds Sports, Bolts & All Hardware or Big Reg's Worm Farm) asks to meet the star once its bar is at least half full with two or more steps to go. The job turns up under Squad ▸ ⋯ ▸ Missions and stays three weeks. Only the club's highest-rated fit player can go. He is away one week, misses that week's match and earns no XP for it. It costs the Snags of one sit-down with that sponsor (25, 30, 40 or 50), and when he is back the bar moves two steps: the confirm shows the bar before and after, and whether it signs. While he is at lunch that sponsor takes no sit-downs ("He's at lunch with them now"); the others carry on. If the last sign space went while he was away, the bar stops one step short and waits. Each sponsor asks once, never within four weeks of the last lunch offer, and never once it has signed. Called home early, he brings nothing, the Snags stay spent and that sponsor's lunch is used up. It needs a placed Sponsor Board. No new save format, no dice, and no match changes. Specs: `docs/specs/club-loop-stage-3b-sponsors.md` (The Long Lunch) and `docs/specs/club-loop-stage-3a.md`. [#1002](https://github.com/ch-leon/nrl-sim/issues/1002)

- **Find Training from Squad.** A named Training control separates free weekly focus from paid Drills. The Training Paddock shows the bank against Chase the Ute’s price and opens that drill directly. [#1069](https://github.com/ch-leon/nrl-sim/issues/1069).

- **QA: the test coaches court sponsors, and the season table is checked.** In a League career with Card Week off, the QA coaches now have a sit-down whenever one can run, cheapest sponsor first, before they book their outreach day, through the same preview and confirm the Sponsors screen uses. `npm run qa:sponsors` prints the sponsors' season table for three clubs in each league, and a test fails if the spec's copy drifts from it. A whole season with all eight signed pays the spec's arithmetic ($22,960 in Local), but that is 11.5% of match income at a club with a level-3 Grandstand, not 15%, and a new club's first season pays about 2% because sponsors sign as the season goes. Real QA careers hold three sponsors in season one at a level-1 board, five in season one and seven or eight by season three when fully built; Snags and quests are the early wait and supporters the late one. No QA coach builds a Sponsor Board, so `npm run soak` takes `--buildings` without `--missions` to hand one over. Nothing in the game changes and no number moved. Spec: `docs/specs/club-loop-stage-3b-sponsors.md` (Season table, with a "For Leon" list). [#1025](https://github.com/ch-leon/nrl-sim/issues/1025)

- **Club loop: three sponsor offers leave the News deck.** In a League career with Card Week off, News no longer draws "Car yard on the hill", "A feed by the gate" or "Pizza on the shorts": the coach signs Dazza's Discount Utes, The Wandering Dim Sim and Dummy-Half Pizza on the Sponsors screen instead. The deck draws from the other 23 cards as often as before, a card of any of the three already waiting is answered as written, a pizza or food truck payment already running finishes its weeks, and Card Week careers draw all three. "Jumpers for sale" and the two "sponsor's upset" cards stay. The match dice don't move, but different News can change who takes the field, so a club loop career's later results can differ (one pinned test seed moved). Spec: `docs/specs/club-loop-stage-3b-sponsors.md` (News cards). [#1024](https://github.com/ch-leon/nrl-sim/issues/1024)

- **Club loop Stage 3b: Office ▸ Sponsors.** In a League career with Card Week off, Office has a Sponsors screen, and named sponsors can now be courted and signed. It shows the Sponsor Board's sign spaces used and free and what the next level holds, the Snags bank and whether this week's sit-down can still run, and the eight sponsors, each with a one-line gag, what it pays in dollars at the club's league ("$160 a match"), its perk, and how to unlock it (supporters still to go, or its quest and count), its bar and the next sit-down's price, or Signed. Pick one, see the price, the Snags left and the bar before and after, then confirm or cancel; the step that signs says what the sponsor pays and gives. A sponsor that can't be approached says why in plain words, and with no Sponsor Board the list shows greyed under a line saying to build one. The screen totals what the signed sponsors have paid this season and shows the Smarts and Snags they add each week. News and a toast say when a sponsor unlocks and when one signs. The Supporters screen's milestone lines name the sponsor each one opens, the Sponsor Board's Build tile and card say its sign spaces now and at the next level, and the Guide's Money page has a Sponsors section. The pizza quest's row now says a finals win counts. Card Week careers have no Sponsors screen, and no match changes. Spec: `docs/specs/club-loop-stage-3b-sponsors.md` (On screen). [#1023](https://github.com/ch-leon/nrl-sim/issues/1023)

- **Club loop: sponsor perks.** In a League career with Card Week off, a signed sponsor with a sign space now gives its perk. Dazza's Discount Utes: Chase the Ute costs 6 Electrolytes, not 8. Crackin' Backs Physio: Ice baths cost 4, not 8. The Wandering Dim Sim: 2 more Snags a week. Big Reg's Worm Farm: 3 more Smarts a week. Dummy-Half Pizza: 3 Electrolytes after a win, on the matches its cash is paid. Sheds FM: every outreach day brings 30 more supporters, up to the usual 3,300. Drills, the Supporters screen and the outreach confirm show the usual figure struck through beside the new one, the weekly Snags line names the sponsors' share, and the match report puts the pizza shop's Electrolytes beside its cash. A perk stops when its sponsor falls outside the sign spaces and comes back when there is space. Studs & Duds Sports' boots wait for gear. Prices and currency only: no morale, stats, XP, injuries or dice, and no match changes. Nothing can be signed in play until the Sponsors screen ([#1023](https://github.com/ch-leon/nrl-sim/issues/1023)). Spec: `docs/specs/club-loop-stage-3b-sponsors.md` (Perks). [#1021](https://github.com/ch-leon/nrl-sim/issues/1021)

- **Club loop: sponsor sit-downs (rules).** In a League career with Card Week off, the club can spend Snags on a sit-down with a named sponsor. Each one costs the sponsor's price and fills one step of its bar, and the last step signs it for good: two sit-downs at 15 Snags sign Dazza's Discount Utes. One sit-down a week across all sponsors. A sponsor that can't be approached says why: no Sponsor Board, locked (with the supporters or quest still missing), no sign space (with the board level that adds one), this week's sit-down already run, too few Snags (with how many more), or signed. The Snags, the bar, the signing and the week's marker save together; a failed save or a refused sit-down changes nothing. Snags only: no cash, stats, XP, morale or supporters, no dice, and no match changes. The Sponsors screen comes in [#1023](https://github.com/ch-leon/nrl-sim/issues/1023); the two rules The Long Lunch ([#1002](https://github.com/ch-leon/nrl-sim/issues/1002)) needs are built and waiting for it. Spec: `docs/specs/club-loop-stage-3b-sponsors.md` (Approaching a sponsor). [#1019](https://github.com/ch-leon/nrl-sim/issues/1019)

- **Club loop: sponsor quests are counted.** In a League career with Card Week off, the three sponsor quests now count from the start of the career, each in the same save as the thing counted. Win the derby: a played league or finals win over the nearest club in the club's own division, so a Sydney or Brisbane club in the Local League has a rival it meets twice a season. A forfeit, a trial and a Cup tie don't count, and a club with no rival in its division needs three league or finals wins instead. Three outreach days: counted when a day is confirmed. A Physio Centre: done when a week settles with one placed, and it stays done if the building goes. Nothing shows a quest yet: the Sponsors screen comes in [#1023](https://github.com/ch-leon/nrl-sim/issues/1023) and sit-downs in [#1019](https://github.com/ch-leon/nrl-sim/issues/1019). What the rest of the game calls a derby is unchanged, Card Week careers count nothing, and no match changes. Spec: `docs/specs/club-loop-stage-3b-sponsors.md` (Quests). [#1018](https://github.com/ch-leon/nrl-sim/issues/1018)

- **Club loop gear: the boot deal and White Boots.** Worn-in Sports Store Specials bring in 2.5% of the League match base when the wearer starts ($200 in Local), listed as Boot deal in the match report. Worn-in White Boots bring in 30 supporters when the wearer scores a try at home in the League, up to twice a season and up to 3,300 supporters. Both pay when the slot settles. Gear rewards arrive in a later Stage 4 update. [PR](https://github.com/ch-leon/nrl-sim/pull/1048)

- **Club loop: earn gear.** With Card Week off, win a played Open Cup tie, either of Mick’s contests or a League title, or have a player ruled out for three weeks. Each source adds its own item to Squad ▸ ⋯ ▸ Kit bag once. Mick names the item and its effect in News. [PR #1054](https://github.com/ch-leon/nrl-sim/pull/1054)

- **Club loop: Kit bag.** Squad ▸ ⋯ shows how many of the eight items the club owns. See what each does and how it’s earned, then give owned gear to a player, swap it or take it off. Squad and Lineup mark wearers, and the player page shows the effect and whether it’s still wearing in. [PR #1047](https://github.com/ch-leon/nrl-sim/pull/1047)

- **Club loop: wear, swap and take off gear.** The kit bag now tracks who wears each item. A signed squad player can wear one item at a time, with free changes between matches while he's at the club. Gear wears in after the next League slot settles. When a player is sold, released, out of contract or retired, his gear returns to the bag with a News line. Effects come in later Stage 4 issues. [#1007](https://github.com/ch-leon/nrl-sim/issues/1007)

- **Club loop gear effects.** The Noggin Bucket shortens a match injury by a week, with at least one week out. The Quiet Mouthguard takes a week off a ban and can get a one-week charge thrown out. The Moon Boot lets an injured player run stat drills at his usual rate, and Industrial Strapping Tape adds a week of recovery each week. Gear needs to wear in first, and the coach gets a News line when it helps. [PR #1046](https://github.com/ch-leon/nrl-sim/pull/1046)

- **Club loop: QA coaches book outreach, and the season table is measured.** The scripted persona coaches in League careers with Card Week off now book the cheapest outreach day that can run each week, and the League persona report gives each season's supporters, Snags banked and outreach days. A test plays the spec's three clubs for 25 slots: no Snags buildings runs 2 days (+60, 28 Snags left), two level-1 buildings 8 days (+240, 55 left, The Hill Has Regulars in slot 16), and a built-up club 8 days (+240, 600 left); the spec's season table now carries those figures. No numbers changed. Spec: `docs/specs/club-loop-stage-2.md` (Season table). [#989](https://github.com/ch-leon/nrl-sim/issues/989)

- **Club loop: the fan day and junior clinics become outreach days.** In a League career with Card Week off, News no longer draws "Put the snags on" or "Juniors on the paddock": the coach books Sausage Sizzle Open Day and Under-9s Chaos Hour instead. The deck draws from the other 26 cards as often as before, a card of either kind already waiting is answered as written, and Card Week careers draw both. Spec: `docs/specs/club-loop-stage-2.md` (News cards). [#988](https://github.com/ch-leon/nrl-sim/issues/988)

- **Club loop Stage 2: Office ▸ Supporters.** In a League career with Card Week off, Office has a Supporters screen: the head count and how far it has moved since the season started, the next milestone and what it brings, the milestones reached, the Snags bank with the week's Snags split into buildings and supporters, the five outreach days with price, gain and why one can't run yet ("Resting 3 more weeks", "Need 6 more Snags", "Needs a home game this week"), and what moves the count and what it already does (crowd, recruits, the board's ask and where it steps up). Book a day, see the price, the Snags left and the count before and after, then confirm or cancel. Reaching a milestone posts a News line and a toast with its name and gift. Snags get a sausage-in-bread icon. The Canteen, Grandstand and Sponsor Board say what Snags they make and which day they open, and the Guide covers outreach, milestones and Snags. Card Week careers have no Supporters screen. Spec: `docs/specs/club-loop-stage-2.md` (On screen). [#987](https://github.com/ch-leon/nrl-sim/issues/987)

- **Club loop gear.** A worn-in Old Bluey's Scrum Cap keeps a player aged 34 to 37 on when his retirement roll would have ended his career. The coach gets a notice when it happens. At 38 he retires and leaves the cap in the kit bag. [PR #1045](https://github.com/ch-leon/nrl-sim/pull/1045)

- **Club loop: weekly Snags and milestone gifts.** In a League career with Card Week off, every settled League slot now pays Snags with Electrolytes and Smarts: the Canteen (4/6/8), Grandstand (5/7/9) and Sponsor Board (3/5/7) at their best placed level, plus 1 Snag for every 300 supporters, rounded down (4 a week for a new club, 11 at 3,300). The same payout marks any supporter milestone the count has reached and pays its gift once (20, 20, 30, 40 and 50 Snags); the season close checks again after a title and the off-season drift. In these careers the Razzle coach takes the job once They've Got a Song Now is reached, and stays open if the count falls. Card Week careers earn no Snags and keep the reputation 50 check. Showing Snags on screen comes in [#987](https://github.com/ch-leon/nrl-sim/issues/987). Spec: `docs/specs/club-loop-stage-2.md` (Snags, Milestones). [#986](https://github.com/ch-leon/nrl-sim/issues/986)

- **Club loop: outreach days (rules).** In a League career with Card Week off, the club can spend Snags on an outreach day that brings supporters in: Under-9s Chaos Hour (always open, 36 Snags, +30), Sausage Sizzle Open Day (Canteen, 30, +30), Autographs at the Servo (Sponsor Board, 30, +30), Bring Your Nan Day (Grandstand, 45, +60, home weeks only) and Club Song Karaoke Night (1,800 supporters, 20, +30). One day every three weeks, and each day rests six. A day that reaches a supporter milestone marks it and pays the supporters' club's Snags gift. Supporters only: no cash, morale or XP, and no match changes. The screen comes in [#987](https://github.com/ch-leon/nrl-sim/issues/987) and weekly Snags in [#986](https://github.com/ch-leon/nrl-sim/issues/986). Spec: `docs/specs/club-loop-stage-2.md` (Outreach). [#985](https://github.com/ch-leon/nrl-sim/issues/985)

- **Club loop: supporter milestones and outreach markers saved.** Save v59 keeps Stage 2's milestone ladder progress (which of The Hill Has Regulars at 1,350, Standing Room Only at 1,500, They've Got a Song Now at 1,800, The Away Bus Is Full at 2,400 and The Whole Town's Here at 3,000 are reached), the supporter count when the season started, and when each outreach day last ran. A new career starts at 1,200 with none reached. An older save gets every milestone its count already passes, with no gift. Nothing changes in play yet; outreach and gifts follow from [#985](https://github.com/ch-leon/nrl-sim/issues/985). Spec: `docs/specs/club-loop-stage-2.md` (Save section). [#984](https://github.com/ch-leon/nrl-sim/issues/984)

- **Club loop: wear, swap and take off gear.** The kit bag now tracks who wears each item. A signed squad player can wear one item at a time, with free changes between matches while he's at the club. Gear wears in after the next League slot settles. When a player is sold, released, out of contract or retired, his gear returns to the bag with a News line. The Kit bag screen comes in a later Stage 4 issue. [#1007](https://github.com/ch-leon/nrl-sim/issues/1007)

- **QA: the test coaches take missions, and the season table is measured.** In a League persona run with `--missions`, the QA coaches now take mission offers and send the scouts through the same preview and confirm the screens use (the Bush Bus first, then the Roundabout; never a call home), each in its own style. A test plays eight careers for each of three club setups and replaces the spec's hand-worked season table: the Roundabout turns up about 2.8 times a season (about $8,000), the Bush Bus about 1.5, and the scouts go once, three or five times depending on the Smarts buildings. `npm run qa:progression` gains rows with and without missions: over three seasons the squad grows a little less with them (1 to 10 stat points). Three seasons with missions in play end with nobody away and every save valid. Nothing in the game changes. Spec: `docs/specs/club-loop-stage-3a.md` (Season table, Built in #1000). [#1000](https://github.com/ch-leon/nrl-sim/issues/1000)

- **Club loop: the Missions screen.** Squad ▸ ⋯ ▸ Missions, beside Drills, puts the jobs in the coach's hands. It lists who's away and the week he's back for, with CALL HOME; the jobs on offer, each with who can go (one of the best nine), the weeks away, the price, what comes back and the week to take it by, or why it can't be taken (one's already out, short of Smarts, no Scout Office, a week still settling); the Skills Camp and Big Mick's two contests, each opening its usual screen; what else can turn up and how; and the last few receipts. Sending one goes offer, then player (everyone in the squad, each who can't go saying why), then for the Bush Bus the position wanted, then a confirm with every match he misses, the week he's back for, the price, the Smarts left and what comes back (the Bush Bus recruit as about so many stars, give or take, never who). Cancel at any step spends nothing. Lineup, Squad and the player page now name the job and the week he's back for, the grounds' Events list shows the open offers and whoever is out, and the Scout Office's tile and card and the Guide's Squad page cover the Bush Bus. League careers with Card Week off only. Spec: `docs/specs/club-loop-stage-3a.md` (On screen, Built in #999). [#999](https://github.com/ch-leon/nrl-sim/issues/999)

- **Club loop: Two Weeks on the Bush Bus.** With a Scout Office placed and 16 Smarts, the coach can send one of the best nine on the Bush Bus when it's on offer, and ask for forwards, halves, a hooker or outside backs. He's away for two weeks. He comes home with one recruit in that group, at the yearly list's quality, and 21 or under with a level-3 Scout Office. The preview says the group, the rating range and the age cap, but never who. The recruit joins the open pool and is pinned at the top of the Recruit list, marked "Found by" whoever went, until next season's list. He's signed like anyone else, for the usual fee and cap room. He comes from the career's own seed, so matches don't change and a reload finds the same man. Called home early, there's no recruit and the Smarts stay spent. The Missions screen comes in [#999](https://github.com/ch-leon/nrl-sim/issues/999). League careers with Card Week off only. Spec: `docs/specs/club-loop-stage-3a.md` (Built in #998). [#998](https://github.com/ch-leon/nrl-sim/issues/998)

- **Club loop: missions send and return, with Open the New Roundabout.** One of the club's best nine can now be sent on an open offer: the fare comes off, the offer is used up and he's away from that save, missing every match (and its XP and the week's training XP) while he's gone. One job is out at a time. When his last week settles he's back for the next match and the reward lands in the same save: the Roundabout pays $3,000 in every league and on every difficulty, booked once as income (`mission: roundabout`), with a News line and a toast from Mick. Watching, skipping, fast-forwarding and reloading all give the same return, and a failed save never pays twice. The coach can call a job off: he's back for the next match with nothing, and the Smarts stay spent. A player who's away can't be sold, released or drilled, and nor can anyone whose leaving would leave his cover short in any week he's away. A career that sends nobody plays exactly as before. No screen yet: the Missions screen comes in [#999](https://github.com/ch-leon/nrl-sim/issues/999), and the Bush Bus can't be sent until its recruit is built in [#998](https://github.com/ch-leon/nrl-sim/issues/998). League careers with Card Week off only. Spec: `docs/specs/club-loop-stage-3a.md` (Send and return). [#997](https://github.com/ch-leon/nrl-sim/issues/997)

- **Club loop: send the scouts.** In a League career with Card Week off, SEND THE SCOUTS sits in the Recruit header with its price in Smarts. It says why when it can't go ("Needs a Scout Office", "Need 12 more Smarts", or while a week or a match is still going). Tapping it asks first: the price, the Smarts left and how many new faces, but not who; Cancel spends nothing. Once they're back the whole list shows with the new faces first, marked New until the screen closes, and the line under the header counts the trips this season. The Scout Office's Build tile and card, and the Guide's Recruiting section, say what the scouts bring. [#994](https://github.com/ch-leon/nrl-sim/issues/994)

- **Club loop: mission offers turn up and lapse.** From Round 1 a job now turns up now and then. Open the New Roundabout comes up about one week in four, never within four weeks of the last time. Two Weeks on the Bush Bus needs a Scout Office and comes up one week in eight, or straight away when a squad player is hurt for three weeks or more, never within six weeks of the last time. Each offer stays open three weeks, none turns up that couldn't be home before the finals, and Mick posts a News line and a toast when one turns up and when one lapses. An offer in its last week joins the "entries close" reminder before an advance, and a fast-forward stops for it. The chance comes from the career's own seed, so matches don't change and a reload gets the same offers. Offers can't be taken yet: sending a player follows in [#997](https://github.com/ch-leon/nrl-sim/issues/997), and the Missions screen in [#999](https://github.com/ch-leon/nrl-sim/issues/999). League careers with Card Week off only. Spec: `docs/specs/club-loop-stage-3a.md` (How a mission turns up). [#996](https://github.com/ch-leon/nrl-sim/issues/996)

- **Club loop: the scouts' rules.** With a Scout Office placed, a League career (Card Week off) can send the scouts out mid-season for 40 Smarts, then 80, 120 and so on, back to 40 in a new season. They bring 4, 6 or 8 new players by Scout Office level, at the same quality as the yearly list, and the Recruit list of 12 is rebuilt with the new faces first. The new faces come from the scouts' own dice, so no match changes, and a reload gives the same players. Rules only: the button on the Recruit screen comes in [#994](https://github.com/ch-leon/nrl-sim/issues/994). Spec: `docs/specs/club-loop-stage-3a.md` (Send the scouts). [#993](https://github.com/ch-leon/nrl-sim/issues/993)

- **Club loop: the mission rules.** The first two missions are written down: Open the New Roundabout (one player, one week, free, brings back $3,000) and Two Weeks on the Bush Bus (one player, two weeks, 16 Smarts, brings back a recruit in the position group you ask for; needs a Scout Office). The game can now say who can go (one of the club's best nine, fit, not away or booked, and with 13 left to cover every match), why anyone else can't, and preview a trip: every match he misses, league or cup, and the week he's back. Trips leave from Round 1 and are home before the finals. A player's camp, contest or mission now covers a run of weeks, so the three are counted against each other in every cover check. Nothing is offered or sent yet; offers follow in [#996](https://github.com/ch-leon/nrl-sim/issues/996). Spec: `docs/specs/club-loop-stage-3a.md` (Who can go, Time away). [#995](https://github.com/ch-leon/nrl-sim/issues/995)

- **Club loop: missions and the scouts' count saved.** Save v56 keeps Stage 3a's missions (the offers open now, when each last turned up, the one away now and a receipt for each that ended) and how many times the scouts have gone out this season. New and older careers start with none of either and play on as before. No rule reads them yet and nothing shows on screen; the scouts and the missions follow from [#993](https://github.com/ch-leon/nrl-sim/issues/993). Spec: `docs/specs/club-loop-stage-3a.md` (Save section). [#992](https://github.com/ch-leon/nrl-sim/issues/992)

- **Three-player scrums in Nines.** Knock-ons and forward passes can give the other side a feed after advantage. Call The Rambo or The long ball from a retained feed, leave the decision to your half, or counterattack after a steal. Career rivals can run scrum plays on every difficulty. [PR #1004](https://github.com/ch-leon/nrl-sim/pull/1004)

- **Supporters in place of reputation.** The coach now reads a head count of supporters wherever the game used to show reputation: the Guide ("Supporters and the board"), the season review ("Supporters 1,200 → 1,530"), News choices and outcomes ("+30 supporters"), the match report and Open Cup entry, the season news line, the board's sacked summary, and the Grandstand and Razzle coach lock reasons ("Needs 1,800 supporters. You have 1,590."). A new club has 1,200; one old reputation point is 30 supporters, the same count that already sets the home crowd. Wording only: the save, crowds, board objectives, free agents and unlocks are unchanged, in every career, Card Week included. Spec: `docs/specs/club-loop-stage-2.md` (Supporters). [#983](https://github.com/ch-leon/nrl-sim/issues/983)

- **Spoken match commentary spike.** Developer settings can play short stock calls for big match moments or read commentary through the phone voice. Stock mode uses placeholder recordings. The switch starts off. [Voice commentary spike](../specs/voice-commentary-spike.md) · [PR #982](https://github.com/ch-leon/nrl-sim/pull/982).

- **Starting and continuing without sound.** If the browser cannot set up Web Audio, you can start a club, choose a league, save and continue without sound effects. [#1467](https://github.com/ch-leon/nrl-sim/issues/1467)

- **Academy Club.** Qualify for Local League finals in a roguelite career with two players aged 21 or under who each start six regular-season matches. Pin the goal on the new club screen and follow it on Club home. The unlocked club starts future careers with an Assistant Coach, two young starters and thin veteran cover. [PR](https://github.com/ch-leon/nrl-sim/pull/956).

- **Club loop: Drills and weekly pay.** In a League career (Card Week off) every settled week, trials, rests and byes included, pays each building's Electrolytes or Smarts once. Squad ▸ ⋯ ▸ Drills spends them: pick a drill and up to three players, see each stat before and after, then tap **Run drill** to apply the gains. Build and the facility card show what each building makes and the drills it unlocks. Buildings no longer add an XP bonus in these careers; Card Week careers keep it. Spec: `docs/specs/club-loop-stage-1.md`. [#965](https://github.com/ch-leon/nrl-sim/issues/965)

- **Club loop drill rules.** The rules for the seven building drills are in: a session spends Electrolytes or Smarts to lift one stat for up to three players (or take a week off injuries with Ice baths), scaled by age and room under the ceiling. Nothing pays out or shows on screen yet; the Drills screen and payout follow in [#965](https://github.com/ch-leon/nrl-sim/issues/965). `npm run qa:progression` now measures four drill setups. Spec: `docs/specs/club-loop-stage-1.md`. [#964](https://github.com/ch-leon/nrl-sim/issues/964)

- **Big Mick’s derby offer (Labs).** Two roguelite starts put Finn Marlow in the same derby with different cover. Keep him at half or send him to the Showground and coach the derby without him. Completing camp earns Finn a personal Invitational entry. Winning its title or scoring four regular carry points earns his card for future careers. [PR #960](https://github.com/ch-leon/nrl-sim/pull/960).

- **Card Week partnerships.** Draft a Common Playmaker halfback for a Finisher or Jets winger, or pair an Offload King prop with a Jets fullback. The card and Lineup name the teammate. On a called Cut-out the pair sets up at the ruck, and the match report records the actual pass and carry. [PR #957](https://github.com/ch-leon/nrl-sim/pull/957)

- **Club loop groundwork.** Careers now save three building currencies (Electrolytes, Smarts and Snags) and the weekly amount each building makes. Nothing pays out or shows yet; drills and payouts follow. Spec: `docs/specs/club-loop-stage-1.md`. [#963](https://github.com/ch-leon/nrl-sim/issues/963)

- **League title invitations.** A first Local or Championship finals title opens an invitation to the next league with the cash won and a preview of rivals, salary cap and match pay. Accept preselects the new league for next season. Not yet preselects the current league and keeps the unlock. [PR](https://github.com/ch-leon/nrl-sim/pull/969).

- **League recruitment timing.** Recruit shows that new players arrive when the coach chooses next season’s league. A reach player’s fee shows the cash still needed. [PR](https://github.com/ch-leon/nrl-sim/pull/967).

- **Weekly training XP.** The summary names the player who earned the most XP, shows his XP before and after, and calls out level-ups and stat increases. [PR](https://github.com/ch-leon/nrl-sim/pull/966).

- **Roguelite.** [Choose Roguelite in New club](../specs/1313-roguelite-start.md). Start a Local club with eight random opening cards, bring up to three more from your library, and collect the opening discoveries after finishing a season. [PR](https://github.com/ch-leon/nrl-sim/pull/955).

- **League titles pay club cash.** A first title pays $40,000 in Local, $80,000 in Championship or $150,000 in Premier. A title the club has already won pays 25%, and a title below one it has already won pays 50%. Season Review and Finance show the booked award. [#821 cash slice](https://github.com/ch-leon/nrl-sim/issues/821)

- **High kicks reach the hands.** The receiver lifts his gaze and opens his hands under the ball. He stays on his feet in space and jumps when a chaser can contest the take. [#931](https://github.com/ch-leon/nrl-sim/issues/931)

- **Coach calls keep their place.** Buttons for regular calls stay under your finger as temporary calls come and go during the same set.

- **Sponsor deals in Card week.** Play Winning run, Cup night or Young guns for a cash payout if you meet the deal. Cards and the week summary show progress. [Card week rules](../specs/846-card-week.md#cards).

- **One-match boosters in Card week.** Give one available player +10, +15 or +20 Strength, Speed, Stamina or Footy IQ for the next club match. The card and Lineup name the match and show the stat change. Your Analyst can bring a free Booster after every third played League match. [Card week rules](../specs/846-card-week.md#cards).

- **Booster previews show the real gain.** Picks and Lineup include existing match bonuses when showing the stat change. You cannot spend a new Booster on a stat that will already be at 100 for that match.

- **Training cards in Card week.** Give one squad player up to +2 Strength, Speed, Stamina or Footy IQ for good. Your Assistant Coach brings a free Training card after every third played League match when a player can use it. [Card week rules](../specs/846-card-week.md#cards).

- **Build counts the debt.** The Build list and placement bar now show the same amount still needed for a new facility, including when the club's cash is negative.

- **Card week signing fees.** Common, Rare and Gold player cards show what they cost to play, including any named release payout. You can keep a card in hand while you save up. [Card week rules](../specs/846-card-week.md#cards).

- **Cap boost in Card week.** Play the free Gold card to raise your salary cap permanently by 5% of the league base, up to three times. [Card week rules](../specs/846-card-week.md#cards).

- **Card week faces show family, type, tier and play price.** Picks, held cards and active cards share the face. Rare signings can appear at all nine positions, and cards show Free to play. [Card week rules](../specs/846-card-week.md#the-pick-screen).

- **Facility blueprints in Card week.** Four buildings start open. Play a blueprint to open any of the other eight before paying its usual Build cost. [Card week rules](../specs/846-card-week.md#cards).

- **Card week Slice 1a balance run** measured the free-card baseline in 480 AU Local League careers. [On-vs-off report](../specs/858-card-week-balance.md)

- **Cards from staff.** Your Welfare Manager can slip a Recovery card into the pick, and your Attack Coach can teach a set play from his speciality. They try after every third League match they watch, and rerolls keep their marked cards. [Card week rules](../specs/846-card-week.md#cards).

- **Card week recovery cards.** Clear one player's fatigue, take 30 fatigue off the squad, or cut two weeks off an injury. Hold up to two recovery cards or play another straight from a pick. [Card week rules](../specs/846-card-week.md#cards).

- **Right-to-left names keep scoring numbers in order.** In the season review and match report, player names keep their natural reading direction without moving neighbouring try counts or scoring minutes. [#624](https://github.com/ch-leon/nrl-sim/issues/624).

- **Fatigue at selection time.** Squad and Lineup show each player's weekly fatigue. Event booking reviews and bonus-match previews name the next League opponent and show how much energy the player is due to start with after recovery. [Card week rules](../specs/846-card-week.md#weekly-fatigue).

- **Settings on the title screen.** Open Developer settings from the save slots or new-club setup to enable experiments before starting a career. [Developer settings](../specs/developer-settings.md#finding-it).

- **Card week faces say what you would get.** A player card names your best man at his position and how much better the new man is at that card's level; the dilemma shows board patience before and after; a trait card says what it does and who it suits, and its player list shows each man's step (I → II); a staff card says what the job does, the weekly wage at that card's level and the fee saved; an attack coach lists the plays he opens; a set play says what the play is and what it saves. Held cards in Cards show the same. [Card week rules](../specs/846-card-week.md#the-pick-screen).

- **Weekly fatigue in Card week.** League appearances add tiredness, bonus events can slow recovery, and tired players start with less energy and a higher injury risk. [Card week rules](../specs/846-card-week.md#weekly-fatigue).

- **Card week deals five cards.** Keep up to two from each League match pick and one from each starter pick. A half-used match pick saves its remaining cards and keep. [Card week rules](../specs/846-card-week.md#rules).

- **Card week offers drop the steal.** League wins now draw every slot from the normal pool. Rival recruits and set plays already in a saved hand or pick are still playable. [Card week rules](../specs/846-card-week.md#rerolls-saved-steals-and-levels).

- **Card week in Labs:** heavy League losses and three-loss runs cost board patience down to one point. Finals tiebreaks count by the recorded winner. After their fifth completed League match, including forfeits, clubs can adopt a Decree for the rest of the season. Match-sheet card bonuses share an eight-point cap per player. [Card week rules](../specs/846-card-week.md#strikes-and-decrees).

- **Tutorial fixes from the iPhone Simulator.** The tutorial's orange ring fits what it points at (it reached into the next card) and moves with the list; scrolled out of view, it goes until the target is back. It only singles out one thing when the step names one (the Training Paddock, Build here, Play Week). Who to sign is your choice, so that step rings the whole player list, or a free agent's whole player page if you open one, and Mick says "Sign a player you can afford". The bubble stands aside on a free agent's page so the player controls stay tappable. On iPhone it no longer stays where it was drawn while its screen slid up. Finishing the tutorial is saved straight away, so an app closed after the first match does not start it again. A long press over the match controls no longer selects text on iPhone. [#838](https://github.com/ch-leon/nrl-sim/issues/838).

- **Card week (Labs test).** Off by default. With Developer settings → Experiments → Card week on, a new League career can tick “Card week (test)”. Three starter picks have their own allowance. Each League match, including a final, deals a fresh pick. When three match picks are already waiting, the oldest expires and the game tells you. The Cards screen shows waiting picks, a five-card hand, active recruits, traits and staff, and a history. Take a card for later or play it immediately. The pick still shows the last match’s tries, line breaks and tackles. [Original experiment](https://github.com/ch-leon/nrl-sim/pull/847).
- **Card week rerolls and card levels.** Reroll a pick for $1,500, with another $1,500 added for each reroll that week. Duplicates upgrade cards from Level I to III. You can see card levels and the next reroll price from Cards. [Card week rules](../specs/846-card-week.md#rerolls-saved-steals-and-levels).

- **League career is the only mode.** A new club no longer asks Classic or League: it starts a League career in Local. An old Classic save is no longer loadable: its slot shows as empty, and the title says “Classic mode has been retired. Start a new League career.” once per launch. Nothing is deleted automatically; the Classic save is overwritten when you start a League career in that slot. League saves are not touched. Import of a Classic file is refused with the same message. A home game still opens Finance and the coach's office, and a derby against the neighbour is still called on the match and in the news, including a trial. On a phone the ladder column scrolls so the table stays reachable under the event cards. [#819](https://github.com/ch-leon/nrl-sim/issues/819) [#834](https://github.com/ch-leon/nrl-sim/issues/834).

- **Stepping down a league.** In a League career, a title won in a league below the club's highest unlocked league is worth half the usual title reputation, rounded down (7 instead of 15, so +210 supporters instead of +450). The League guide's Ladder page gives both figures.

- **Guide prices match the game.** The Grounds page reads every facility price from the facility list, so the Grandstand now shows $30,000 and the Sponsor Board its match-based income instead of an old weekly figure. The Events page no longer says story cards are off in a League career. The board stops setting a building goal once every facility is at level 3.

- **The Big Three.** A new League career's Premier League has three clubs well above the rest: in AU the Redcliffe Reapers (78), Woolloomooloo Wolves (76) and Southport Stingrays (74); in the UK the Ashcombe Lanterns, Yewbridge Runners and Bramblewick Foundry. They carry an 18-player squad under a $750k cap and grow toward their own level rather than the league's, so they stay ahead. The other five Premier clubs stay at 57 to 65. The board never asks a club to finish above all three, or above any one of them unless it is the derby. Careers started before this keep their old Premier League.

- **The Bali trip waits for next season's league.** In a League career, a story card offered or still open when the season closes is answered once next season's league is confirmed, so a trip incident lands in the new year and no longer stops the league choice. A save already stuck this way is repaired on load. [#837](https://github.com/ch-leon/nrl-sim/issues/837).

- **Season-one unlocks in League career.** The Coach's Office and Finance open after your first home game once the trials are done, and the Video Room and Physio Centre on your first win or at league round 2. The round rows count league rounds played, not calendar weeks, and the Grandstand opens at the league's last regular round or reputation 40. Lock reasons say "league round". [#831](https://github.com/ch-leon/nrl-sim/issues/831).

- **Set-play tap.** Calling a play from the match tray now hits at once: the tile lights under the finger, a CALLED banner names it, and a short sting plays. A buzz fires where the phone supports it. When the play comes off — a bust, a line break or a try — the camera pulls in, the crowd lifts, and the commentary credits PLAY CALLED. A breakdown stays a quiet read. Match results are unchanged. [PR #828](https://github.com/ch-leon/nrl-sim/pull/828). [#825](https://github.com/ch-leon/nrl-sim/issues/825).

- **Story events in League career.** The Classic deck, including the wildcards and the Bali trip, now turns up in a League career. Cards follow the 25-week year, the trip is offered when the season closes, and a player away at Skills Camp or a booked event is not the subject of a card. A wildcard ban misses real fixtures. [#820](https://github.com/ch-leon/nrl-sim/issues/820).

- **A title season is not a sacking.** Finishing outside the board’s ladder target still meets that goal when the club reaches the grand final or wins the title, in Classic and in a League career. Winning the title never ends the season in a sacking, even if another goal is missed. A building goal only asks for facilities the cash can pay for. The persona report names the goal missed in every sacking. [#692](https://github.com/ch-leon/nrl-sim/issues/692) ([PR](https://github.com/ch-leon/nrl-sim/pull/826)).

- **A ground that grows** ([PR #827](https://github.com/ch-leon/nrl-sim/pull/827)). A home match draws the hill until you build a Grandstand, then a stand with more rows and a roof at each level. The Sponsor Board is signage and the Canteen a food stall. Seats fill with that day's attendance against capacity. An away ground follows the home club's league: smaller in Local, the full ground in the Premier League. [#824](https://github.com/ch-leon/nrl-sim/issues/824).

- **Open-side shifts through hands.** When a ruck is near one touchline and the support can get into position, balanced and wider sides can work the ball all the way to the opposite winger through normal catches and passes. Cover, handling errors and missing support can end the move. Short-side carries, coach calls and learned plays still have their place. Ported from [draft PR #799](https://github.com/ch-leon/nrl-sim/pull/799). [#798](https://github.com/ch-leon/nrl-sim/issues/798).

- **Repeat one-on-ones.** A first step, fend, bust, run-down or solo held-up keeps the commentator's own line. A repeat names both players and briefly links them on the pitch. The pair's second win holds the strip; a later repeat is an ordinary line. A tactic counter, or any line the strip is already holding, stays, and the repeat is said after it. Match Lab remembers the same actions when you seek. Ported from [draft PR #792](https://github.com/ch-leon/nrl-sim/pull/792). [#662](https://github.com/ch-leon/nrl-sim/issues/662).

- **Penalty advantage.** After an ordinary offside at the ruck, the referee holds the whistle for up to 3.5 seconds while the attack still has the ball. Eight metres, a line break or a try takes the advantage. If the chance dies, play comes back to the original mark for the penalty. High shots and bin-worthy fouls are whistled at once. Ported from [draft PR #791](https://github.com/ch-leon/nrl-sim/pull/791). [#659](https://github.com/ch-leon/nrl-sim/issues/659).

- **Dummy-and-go.** When a runner is available, a carrier can turn his shoulders and show the ball in both hands before pulling it back into his carry. The closest defender can slide toward the runner or stay square and close the carrier down. The normal tackle contest applies in both cases. Ported from [draft PR #790](https://github.com/ch-leon/nrl-sim/pull/790). First slice of [#653](https://github.com/ch-leon/nrl-sim/issues/653).

- **Try-saving tackles in the corner.** A fullback can come across to cover an open run down the edge. If he reaches the runner before the line, he can dive at his legs for a tackle or miss and leave the runner free to ground it. The play-by-play calls each result. Ported from [draft PR #789](https://github.com/ch-leon/nrl-sim/pull/789). This slice of [#652](https://github.com/ch-leon/nrl-sim/issues/652).

- **Posts charge.** A prop with Wrecking Ball II or III can call for a short ball from dummy-half near the posts. He straightens toward the uprights with a small first-contact edge. His full name is on the banner and the commentary credits a bust, fend or try. Either side can launch it once a half, and the line can still stop him. Ported from [draft PR #788](https://github.com/ch-leon/nrl-sim/pull/788). First signature from [#663](https://github.com/ch-leon/nrl-sim/issues/663).

- **Directional wind on long punts.** The match seed fixes which way the wind blows. Punts carry further and come down sooner with it, while those kicked into it land shorter and hang longer. The wind holds its direction when the teams swap ends, changing who gets the help. The corner and halfway flags and wind streaks show the direction. Ported from [draft PR #787](https://github.com/ch-leon/nrl-sim/pull/787). This slice of [#661](https://github.com/ch-leon/nrl-sim/issues/661).

- **The score and clock shape the last tackle.** In the final minute, a side within a converted try plays more ball inside the opposition 40. A side protecting a one- or two-point lead favours a territory punt when it has room to land one. Coach calls and set plays still lead. First slice of [#651](https://github.com/ch-leon/nrl-sim/issues/651). Ported from [draft PR #786](https://github.com/ch-leon/nrl-sim/pull/786).

- **Impact interchanges.** A tired player jogs toward his bench while his replacement gets a short burst on a carry or extra grip on a tackle. Watch for **FRESH LEGS** on the first two involvements. Ported from [draft PR #785](https://github.com/ch-leon/nrl-sim/pull/785).

- **Goal-line stands.** Repeat sets starting inside the opposition 20 draw the defence in toward the ruck and cost it more legs. The attack looks for a short forward drive, a wide shift or a kick into the corner. The second straight set gets a banner, commentary and a crowd swell. Ported from [draft PR #784](https://github.com/ch-leon/nrl-sim/pull/784).

- At a penalty or 20 m restart, a captain can call a quick tap while defenders are still getting back. The taker nudges it with his boot and regathers, with **QUICK TAP!** on the pitch. Short defenders have to reach the 10 m line before tackling. Ported from [draft PR #783](https://github.com/ch-leon/nrl-sim/pull/783).

- **Touch judges in open play.** The same two officials jog along the touchlines in career matches and the Match Lab, one on each side. They catch up to kicks, turn with play and carry their flags low. Ported from [draft PR #782](https://github.com/ch-leon/nrl-sim/pull/782). [Match presentation](../specs/match-big-moments.md#touch-judges-in-open-play)

- **Kick returns with support.** A player who takes a long punt or bomb cleanly in space bursts toward the clearest lane. The two nearest available teammates peel in behind for a pass. A close chase can stop the return at the catch. Ported from [draft PR #781](https://github.com/ch-leon/nrl-sim/pull/781).

- **Dummy-half reads tired markers.** When the markers are tired, dummy-half is more likely to run from the play-the-ball. If their legs tip the choice, a Tired Marker cue and the commentary explain the dart. A tired onside line also advances a little slower. Ported from [draft PR #780](https://github.com/ch-leon/nrl-sim/pull/780).

- **SuperCOOKED look, follow-ups.** The Undo toast counts down on a bar along its foot. The title's messages (a failed import, a save from a newer version) are toasts at the foot of the screen. Each save slot shows the club's ladder place ("Season 1 · Week 2 · 3rd"). Contracts says when each deal ends ("S2"), keeping the weeks, in amber, for one about to lapse. Ported from [draft PR #779](https://github.com/ch-leon/nrl-sim/pull/779).

- **Intercepting a pass.** The defender reaches into the pass, draws the ball to his body and carries it away on the turn. Ported from [draft PR #769](https://github.com/ch-leon/nrl-sim/pull/769).

- **Six-again signal.** On a ruck infringement that resets the tackle count, the referee raises his arm, circles it and lowers it while the attack plays on. A try or a penalty takes over, and the signal ends if play stops or the ball changes hands. Ported from [draft PR #767](https://github.com/ch-leon/nrl-sim/pull/767).

- **A second kicking option on the last tackle.** On the last play-the-ball the halfback sets up flatter on the open side and the five-eighth drops behind on the other. Once the heel is played, the onside line can come up. If a defender is closing on the halfback and the five-eighth has more room, dummy-half finds him. He then makes the ordinary kick, run or pass. A directed last-tackle call, a set play or a manual pass keeps the usual path. `secondKicker.on:0` restores the single kicker and the previous ruck. Ported from draft PR #760, part of [#650](https://github.com/ch-leon/nrl-sim/issues/650).

- **Attacking bombs to the corner.** When an onside winger has time to chase, an ordinary attacking bomb can drop in his corner, 8–12 m from the try line and from touch. The fullback reads that aim while the kicker winds up, and the usual contest decides who takes it. Inside 22 m the bomb joins the last-tackle kick choices only if that chase is on. A midfield bomb, a winger who cannot get there, a Lab aim or a scripted kick keeps the fullback's patch. `wingBomb.on:0` turns the corner off. Ported from draft PR #757, part of [#650](https://github.com/ch-leon/nrl-sim/issues/650).

- **Grubber kicks.** The oval tumbles end over end as it skips along the turf, then settles on its side for the chase. Ported from [draft PR #777](https://github.com/ch-leon/nrl-sim/pull/777). [Match rules](../specs/BAK-208-match-rules-and-skills.md#44-kicks--first-slice-implemented-long-bomb-grubber-chip-cross-field)

- **Long punts into space.** On an ordinary territory punt, the kicker reads the fullback. If he has shaded more than 6 m off centre and the opposite landing is clear, the kick goes there, still at least 12 m from touch, with the same depth and the same accuracy roll. A centred fullback, a covered lane, a Lab aim, a coach kick call, a 40/20 or a touch-finder keeps the existing target. `longKick.on:0` turns the read off. [PR #773](https://github.com/ch-leon/nrl-sim/pull/773), ported from [draft PR #756](https://github.com/ch-leon/nrl-sim/pull/756), part of [#650](https://github.com/ch-leon/nrl-sim/issues/650).

- **Offloads in contact.** A tackled runner can get one arm free and send the ball to a support runner while the defender holds on. The flight starts at the releasing hand. Ported from [draft PR #766](https://github.com/ch-leon/nrl-sim/pull/766).

- **One-on-one sidesteps.** When a ball carrier beats a defender with a step, the runner plants and cuts away. The beaten defender reaches into the old running line and gathers his feet to chase. Ported from [draft PR #765](https://github.com/ch-leon/nrl-sim/pull/765).

- **Conversion touch judges.** Two officials watch from the goalposts. Both raise their flags vertically on a make and wave them side to side at the waist on a miss. [PR #778](https://github.com/ch-leon/nrl-sim/pull/778)

- **Loose-ball pickups.** The player who gets to a loose ball in open play drops his hips, scoops it from the turf and tucks it into his running or standing carry. Ported from [draft PR #764](https://github.com/ch-leon/nrl-sim/pull/764). [Match rules](../specs/BAK-208-match-rules-and-skills.md#44-kicks--first-slice-implemented-long-bomb-grubber-chip-cross-field)

- **Fielding a grubber.** When a player reaches a grubber on its final bounce, he gets his hand down to the ball and scoops it into his carry as it touches the turf.

- **Centre carries out wide.** A centre catching an ordinary pass near touch reads the nearest free defender ahead. He straightens onto the outside shoulder of a man holding infield, or cuts back inside a man sliding toward touch, and only when that lane has room. The read lasts at most 0.9 seconds. A covered lane, a square defender, a manual step or a set play leaves the usual gap-seeking carry. Pass, sprint and contact odds are unchanged. `live.centreShoulderTicks:0` turns the read off. [PR #770](https://github.com/ch-leon/nrl-sim/pull/770), ported from [draft PR #755](https://github.com/ch-leon/nrl-sim/pull/755), part of [#649](https://github.com/ch-leon/nrl-sim/issues/649).

- **Contested bombs.** The chaser and receiver plant and leap as an open-play bomb comes down. The player who takes it gathers it in the air. On a spill, both land empty-handed and the ball bounces free. Ported from [draft PR #761](https://github.com/ch-leon/nrl-sim/pull/761). [Match rules](../specs/BAK-208-match-rules-and-skills.md#44-kicks--first-slice-implemented-long-bomb-grubber-chip-cross-field)

- **SuperCOOKED look, Phase 6 (screens with no mockup):** Contracts in the Recruit row look (a Renew that can't go says why on the row); the rival squad opens on the pitch in their kit, read-only, with the list a tap away; the expansion intro in the season review's layout with one Carry on; Coach calls and the Playbook as tile grids (calls grouped by Coach's Office level, locked groups saying what opens them; each play's IQ check as a pill); the Guide as a topic list beside the page; History's records and season books and Finance's Season P&L and Ledger as label/value rows and mono tables; the long-advance question and the update bar in the confirm and toast looks. Nothing was taken out ([docs/specs/ui-supercooked.md](../specs/ui-supercooked.md)).

- **SuperCOOKED look, Phase 5 (App):** the title shows the wordmark beside three save-slot cards: your last-played club gets the one orange Continue, and each save's exports, New club and Delete sit behind its ⋯. A new club is set up in three steps (Town, Club, Start) with a step bar and ◂ Back on each: one big town search, then the names, colours (a faded colour says why) and the drawn player in your kit, then a summary card, difficulty as three cards and the "played before" tick box. The league loading screen, the tutorial bubble (the screen dims round the ringed target), the weekly summary (four blocks with the board's mood as a pill), the season review (a finish banner, then the season in two columns), Settings, the sacked card and the paywall take the new look. Nothing was taken out ([docs/specs/ui-supercooked.md](../specs/ui-supercooked.md)).

- **Nearby defender honours the back-door lead.** During a back-door play, the nearest free line defender within 8 m of the lead holds his depth and shades across toward that runner for up to eight ticks (0.4 s). Committed tacklers keep tracking the half. Markers, retreating defenders and the fullback keep their jobs. He returns to his line when the pass goes, the run stops being a threat, or the time is up, and that play does not pick a replacement. Pass, catch and contact odds are unchanged. `shapes.leadDecoy.on:0` leaves the line as it was. [PR #762](https://github.com/ch-leon/nrl-sim/pull/762), ported from [draft PR #744](https://github.com/ch-leon/nrl-sim/pull/744) onto the back-door packet in [PR #722](https://github.com/ch-leon/nrl-sim/pull/722), part of [#649](https://github.com/ch-leon/nrl-sim/issues/649).

- **Events on the club home** ([PR #752](https://github.com/ch-leon/nrl-sim/pull/752)): the Events card names Big Mick, Skills Camp and Open Cup, shows the nearest deadline and opens their booking screens. Play Week and fast-forward warn before unentered opportunities close, including the later-opening Invitational. Coaches can review or deliberately continue without entering; missed entries explain when they return.

- **Readable player details on small phones** ([PR #745](https://github.com/ch-leon/nrl-sim/pull/745)): the narrow player header stacks its status pills; on short, narrow screens the whole player sheet scrolls so long names, every tab and Deal actions remain readable at Larger text.

- **Stable challenge controls** ([PR #750](https://github.com/ch-leon/nrl-sim/pull/750)): entry, booking, coaching and result dialogs keep a bounded height so notifications cannot move Confirm or Back to club away from your aim. Long details scroll inside the card. [Verification](../status/2026-11-individual-challenges.md)

- **Big Mick’s Break the Line.** Send one player to the Week 6 Showground contest and pick their move in each carry and tackle. The player misses that club fixture and returns before Week 7 with development. A title adds $8,000, a personal honour and permanent club access to the harder Week 14 Invitational. Its title pays $16,000. League shows booking windows, cover and earned and paid rewards. [Rules and guide](../specs/individual-challenges.md) · [Original PR #745](https://github.com/ch-leon/nrl-sim/pull/745) · [Verification and release evidence](../status/2026-11-individual-challenges.md)

- **iPhone app, Phase 5 (club widgets):** a **Big Coach** widget for the iPhone's lock screen (rectangular and inline) and home screen (small and medium): your next match as the game words it, the best player you have injured and how many rounds until he is back, and the points you have banked to spend. It counts in game rounds and only changes when you play; the game writes it when the week advances, a match is played, points are spent or an injury changes. Tapping it opens the game. Needs the shared App Group (still to prove on a free-signed phone). Website and Android unchanged. [docs/ios-test-build.md](../ios-test-build.md#widgets) · [spec](../specs/ios.md)

- **iPhone app, Phase 4 (captain icon):** the Live Activity's ball is now a little captain in the brand colours, in four poses: carrying the ball, diving for a try, wrapped up after a big hit, and arms up at full time. It changes only when an update arrives and holds until the next; on a squeezed Dynamic Island it shows alone in a small circle. Built and compiled, not yet seen on a phone. Website and Android unchanged. [docs/ios-test-build.md](../ios-test-build.md#lock-screen-and-dynamic-island) · [spec](../specs/ios.md)

- **iPhone app, Phase 3 (lock screen and Dynamic Island):** a match you are playing shows on the iPhone's lock screen and in the Dynamic Island as a Live Activity: both clubs (yours starred), the score, the half and minute as of the last big moment, that moment in one line, and live, paused, half-time or full time. It updates on tries, goals, big hits, sin bins and the breaks; only full time lights the screen. Leaving the app should show it paused and tapping it should return you to the match; leaving the match ends it. The app updates it itself, so nothing paid is needed. Not yet seen on a phone or in the Simulator (compiled only). Website and Android unchanged. [docs/ios-test-build.md](../ios-test-build.md#lock-screen-and-dynamic-island) · [spec](../specs/ios.md)

- **SuperCOOKED look, Phase 3 (Club):** the decisions card on the grounds shows the count in an orange disc over the first one waiting, and the dock labels the money CASH. Build tiles and the building card take the new look; the card shows the level as three bars and Now beside the next level (a training facility's XP boost as the big figure). The League sheet heads its ladder "LADDER" with the round and the finals cut, shows form as lettered dots, and puts the next opponent in a card over your fixtures (a tap opens the full preview). Nothing else changed ([docs/specs/ui-supercooked.md](../specs/ui-supercooked.md)).

- **SuperCOOKED look, Phase 1 (Squad & player):** Squad opens on the pitch: your nine as player cards in their lanes, the bench and reserves beside them; tap a card for his page, or Swap (or a long press) then a card to choose who goes there. List shows the squad by position group with each group's four stats, stars, fitness and where he is in the side. Plan, Plays and the training focus are in the ⋯ at the top right. The player page has four tabs: Stats (spend level points here when "Spend points myself" is on in Settings), Traits, Deal (goal-kicker and captain, the contract, Renew / Sell / Release) and Record (level, potential, morale, injury risk, tallies and club history). Recruit gains a position filter, faces, stars and what a young player grows to. Nothing was taken out ([docs/specs/ui-supercooked.md](../specs/ui-supercooked.md)).

- **SuperCOOKED look, Phase 4 (Office):** the Office sheet gets a head and rings the tiles that want you. Finance shows its tiles on ringed panels and says what cash pays for. Staff & Board shows patience as five pips, each objective as a card with its chip, each role's weekly wage, and outlined Hire buttons. News is a flat feed with a dot for each kind and the coach's lines in italics; History shows each season as a card; Kit puts each preview on its own panel; a decision's choices are cards with Sure and risk pills. Nothing else changed ([docs/specs/ui-supercooked.md](../specs/ui-supercooked.md)).

- **Skills Camp:** book one free annual place in Weeks 1–4, send a squad player away for the Week 5 league opener, and get him back before Week 6 with a saved development report. The League view shows named cover, the chosen focus, XP and cancellation terms. Automatic cover keeps the preferred team; actual awards use existing age/trait modifiers, point spending and ceilings. Release checks are tracked in the [evidence record](../status/2026-11-player-assignments.md) for [PR #742](https://github.com/ch-leon/nrl-sim/pull/742).

- **iPhone app, Phase 2 (durable saves):** in the iPhone app every save is also kept as a native file, so a career survives iOS clearing the web view's storage. It comes back at the next launch, and a deleted slot stays deleted. Export opens the share sheet (Files, AirDrop). The website and Android are unchanged. [docs/ios-test-build.md](../ios-test-build.md#saves-on-iphone) · [spec](../specs/commercial-saves.md)

- **iPhone app, Phase 1 (the shell):** the game now builds as an iPhone app, **Big Coach**, from the same code as the website and the Android test build. Landscape only, iPhone only, full screen with no status bar, the home bar dimmed while you play, no page bounce, the ball icon and a launch screen in the brand's ink. Leon runs it on his own iPhone from Xcode with a free Apple ID (re-run every 7 days). Analytics and the store rules now know the iPhone app from the website and Android. [docs/ios-test-build.md](../ios-test-build.md) · [spec](../specs/ios.md)

- **SuperCOOKED look, Phase 2 (Match):** the score bar sits top centre with the clock between the scores, and a chip under it says whose ball and the tackle. One bottom bar holds Coach, the latest commentary line (tap it for the full log) and pause / speed / skip; speed is one button that steps 1× → 2× → 4× → 8×, and the LOG on/off switch is gone. The coach tray, the half-time sheet (with the Analyst, where the other side goes when behind), the pre-match Game plan, the full-time card (your Player of the Match with his face and stars) and the match report (five numbers, All stats for the rest) take the new look. Nothing else about the match changed ([docs/specs/ui-supercooked.md](../specs/ui-supercooked.md)).

- **Optional Open Cup:** AU and UK League coaches can enter free through Week 6, change their choice before the draw, or sit out while the AI cup continues. Played wins earn separate cash prizes and reputation; a played-final title preserves the full registered squad in History. Withdrawal forfeits the next actual tie on its date and keeps earlier winnings. The League card publishes the dates and rules, and reports read saved income/prize receipts. Club cap capacity stays unchanged. Initial prize values remain for testing. [PR #736](https://github.com/ch-leon/nrl-sim/pull/736) · [Implementation and release checks](../status/2026-11-open-cup.md)

- **SuperCOOKED look, Phase 0 (Foundations):** the game is now **Big Coach** ("a SuperCOOKED game"): the SuperCOOKED palette (navy and ink, one orange primary a screen, green good / amber watch / red bad), self-hosted Oswald, Inter, JetBrains Mono and Archivo Black, the text wordmark on the title and the rotate card, an ink dock and toasts, white selected tabs inside sheets, and PLAY WEEK turning navy while a sheet has its own primary. Adds the shared parts later phases build screens from (status pill, stars, stat tile, player card, confirm dialog, empty state, locked tile). Layout and behaviour are unchanged ([docs/specs/ui-supercooked.md](../specs/ui-supercooked.md)).

- **League career is the game.** Start in Local in Australia or the UK. A finals title unlocks the next league permanently. At season review, choose where to play next year. Moving down preserves the club’s salary-cap capacity, and each match pays at the chosen division’s rate. Classic careers are retired rather than loaded. [Merged PR #719](https://github.com/ch-leon/nrl-sim/pull/719) · [Verification](../status/2026-11-league-selection.md)

- **Back-door support runs:** a fourth ordinary attacking shape. A forward starts his lead run as the ball is heeled and the fullback sweeps wide from depth, so the half can pass behind the lead to the fullback running onto the ball. Who gets the ball is still the ordinary receiver choice, with the usual pass, catch and interception odds; a different pass, a coach call or a set play ends the option. `shapes.backDoor.on:0` restores the three-shape match exactly. [PR #722](https://github.com/ch-leon/nrl-sim/pull/722), part of [#649](https://github.com/ch-leon/nrl-sim/issues/649).

- **Attacking shapes:** free players prepare a compact forward pod or an edge shift during established tackle contact and carry that choice into the play-the-ball, alongside the existing spread. The selected players must be close enough to form it; the pod uses two forwards and a nearby free half. Real seed-1 play demonstrates both structures settled before release. [PR #715](https://github.com/ch-leon/nrl-sim/pull/715), the first slice of [#649](https://github.com/ch-leon/nrl-sim/issues/649), preserves explicit instructions, receiver commitment and unassigned support runners. The initial Expansive win-rate drop did not replicate on fresh seeds; defaults remain unchanged. Merged through #715 on 17 November. Back-door support runs are in #722. The bounded lead read is the follow-up above; wider decoys remain later.

- **Real players and funded transfers** ([PR #716](https://github.com/ch-leon/nrl-sim/pull/716)): review the actual buyer, fee and unchanged deal before selling; the same player joins that club. Sale and event recruitment fees appear under Transfers in Finance. Market refreshes reveal existing unsigned players, club spells remain readable, and History includes retired people. Annual births are bounded. Emergency scholarships only replace unavoidable expiry/retirement vacancies below 13; injuries and bans no longer manufacture extra players. Save v30 retains supported v28/v29 careers.

- **Played-match income and upfront investments** ([PR #695](https://github.com/ch-leon/nrl-sim/pull/695)): base, venue and small result payments settle once with the fixture; byes and waiting pay nothing. Rival wallets pay for signings/releases. Staff appointment fees and Grandstand 30k/60k/90k purchases are upfront, with refunds based on recorded spend. v29 records kickoff promises and receipts; v28 loads without retroactive income.

- **Short-handed play near touch.** Empty lineup spots and players walking to or serving time in the sin bin give runners the same room as an empty sideline. Players rejoin normal contact as soon as they return to the field. A match parked under earlier rules restarts from kick-off with the same fixture. The career stays intact. [#1460](https://github.com/ch-leon/nrl-sim/issues/1460)

- **Whistle cleanup:** a player still in the sin bin fades from his seat with his side at half-time and full time, and returns with the restart. The fade finishes completely; retained tackle artwork, carrier markers, bin cards and gas/fatigue bars clear for the break picture and restore on replay ([PR #706](https://github.com/ch-leon/nrl-sim/pull/706), merged 17 November).

- **Connected big moments:** kick follow-through lowers into the continuing run or settled stance; aerial landing loads into the same carry pose; try recovery uses palm and knee support before entering celebration. Knee slides settle once, and the empty goal-kick tee stays put as the kicker turns. Uses the connected handling poses with existing event timing and possession ([PR #705](https://github.com/ch-leon/nrl-sim/pull/705)).

- **Connected handling:** the actual receiver prepares his hands during an incoming pass, with his running stride continuing underneath. Pickup finishes in the carry pose, the passer turns through release, and flight sprites meet the painted hand anchors. Nearby defenders can brace as they approach the current carrier. This uses actual flight and possession facts; pre-release calls remain separate gameplay work ([PR #703](https://github.com/ch-leon/nrl-sim/pull/703)).

- **Receiver preparation:** an ordinary dummy-half commits to his pass four ticks before release. The intended receiver raises an arm while keeping his running stride; a changed instruction or invalid recipient cancels the call. Interceptions and spills still resolve normally ([PR #707](https://github.com/ch-leon/nrl-sim/pull/707), merged 17 November).

- **Contact weight and recovery:** tackle holds use planted support feet, falls land more sharply, and players recover through supported poses. Defenders clear the carrier in sequence and finish at their live positions before the shared tackle artwork hands back to ordinary movement. Existing contact outcomes and ball ownership are preserved ([PR #701](https://github.com/ch-leon/nrl-sim/pull/701)).

- **Everyday match movement:** players lean into starts, take braking steps and plant into turns. Nearby defenders watch the ball while shuffling or backpedalling, including during a pass. Short support/transfer cycles follow distance travelled; the Art Lab Footwork control previews each pose. This builds on the art foundation and preserves match decisions ([PR #699](https://github.com/ch-leon/nrl-sim/pull/699)).

- **Match art foundation:** ordinary movement and handling use a new side profile alongside the front/back views. Editable torso and handling poses give players clearer shoulders, hands and exposed ball panels; the pitch has quieter grass texture and the crowd has softer shirt contrast. Art Lab has a Side view control. Contact, ruck and kick sequences keep their existing directional artwork, and match decisions and player identities are preserved ([PR #697](https://github.com/ch-leon/nrl-sim/pull/697)).

- Signing a player takes the cash for one year's wage (a quarter for an Academy prospect, less a Scout Office discount on the fee only) and room under this season's salary cap. Both are checked before anything changes, so a signing that does not fit is refused and the books stay as they were. A renewal costs nothing, and only in the last season of the current deal: it is priced on his ability now, starts the season after that deal, and has to fit the cap in the season it starts. It does not move the weeks left or the salary already signed. A second renewal in the same season does nothing. Releasing him shows the cash payout and the cap it frees, and is refused when the cash is short. There is no buyer for a sale yet. A rival's later signing is refused when it does not fit the annual cap. Rival wallets are not charged the fee until they have match income ([#558](https://github.com/ch-leon/nrl-sim/issues/558)).

- A new career keeps club cash and the salary cap apart. Player salaries are a season commitment against the cap and no longer come out of the bank each week, and the weekly running costs and facility upkeep do not either. Gates, sponsors and prize money still land as cash and do not change the cap. The Finance screen shows the cash balance, this season's cap and next season's commitments. Careers saved before this change are refused and kept, so they can be exported; they are not converted ([#557](https://github.com/ch-leon/nrl-sim/issues/557)).

- Portrait is blocked on a touch phone. The title, menus, grounds and live match all sit under “Turn your phone sideways” until the phone is landscape, and the Android app locks to landscape. The upright Club home sheet is gone. A desktop window is never blocked ([PR #690](https://github.com/ch-leon/nrl-sim/pull/690)).

- The scripted persona playtesters record a weekly money and XP diary and spend stat points in character (optimal, spend-by-focus, random, or half). This is a measurement tool. A normal career still spends points by focus automatically ([PR #691](https://github.com/ch-leon/nrl-sim/pull/691)).

- More options on the last tackle: the kicker weighs kicking, running it and shifting it wide by field position, his side's style, his boot, his outside backs' pace and, in the last minute, the score. Between even sides the last tackle is a kick 62% of the time (was 69%) and a pass 15% (was 8%). Awaiting lab sign-off ([PR](https://github.com/ch-leon/nrl-sim/pull/687), [issue](https://github.com/ch-leon/nrl-sim/issues/650)).

- A carrier at the try line can be held up: any tackler on him there may stop the try, more surely with two or three men on him and less surely against a carrier at full pace. Play restarts with a play-the-ball 10 m out (a handover on the last). It shows as `HELD UP!` with a commentary line, in about one match in five between even sides (20 to 30% of matches across scenarios), for about 0.2 fewer tries a match, measured on top of the last-tackle options. Awaiting lab sign-off ([PR](https://github.com/ch-leon/nrl-sim/pull/686), [issue](https://github.com/ch-leon/nrl-sim/issues/652)).

- The pass finds one of the near-best options by weight, not always the single best man, in open play and from dummy half, so a set's first receiver varies more (the chance two first passes on the same tackle find the same man falls from 32% to 26% between even sides). Step 1 of the attack-shapes work; awaiting lab sign-off ([PR](https://github.com/ch-leon/nrl-sim/pull/684), [issue](https://github.com/ch-leon/nrl-sim/issues/649)).

- Developer settings is in Settings on every build (GitHub Pages, the Android test APK and local dev). Overrides and experiments stay off until you turn one on, so a normal career plays as before. Analytics stays on unless the address has `?labs=1` or a developer override, experiment or playtest career is actually on. Before launch, set `VITE_DEV_SETTINGS=0` or remove Developer settings ([PR #683](https://github.com/ch-leon/nrl-sim/pull/683)).

- Normal 2:30 clock halves on a 100m field; the existing Experiments panel offers browser-local 100m/80m/60m choices between matches ([PR #678](https://github.com/ch-leon/nrl-sim/pull/678)).

- Match watchability, wave 1 ([PR](https://github.com/ch-leon/nrl-sim/pull/676), [tracker](https://github.com/ch-leon/nrl-sim/issues/626)):
  - A phone shows more of the play: the canvas renders at the screen's pixel density, so a 2× phone sits at ×1.5 (about 14 of 18 players in view, was 11) and big hits and tries zoom in. Developer settings can switch back to the old resolution to compare frame rate. A browser drawing without a GPU (software WebGL) stays at 1×, and the hand-off to a match no longer waits on painting the players' rings, the night light map or the last stadium textures.
  - A match starts at ×2. Contact plays at the chosen speed, and the ruck is not doubled again at ×2.
  - Players face the way they move on screen, and the run is a real stride driven by distance run, with a breathing idle.
  - Three sizes of big moment: a try, a clean break or a 40/20 slows the match; a big hit, bust, strip or intercept freezes for a beat and shakes; the rest keep their pop-up. Only a clean break (about 3 a match) gets the big call.
  - Match sound: a crowd that rises near the try line and on a break, the whistle, the siren, a boot on the ball, a heavier big hit, and a groan when you concede. Not yet listened to by a person.
  - The balance report has a watchability table: lead changes, late margins, how tries are scored and what sides do on the last tackle.

- Match watchability, wave 2 ([PR](https://github.com/ch-leon/nrl-sim/pull/676), [tracker](https://github.com/ch-leon/nrl-sim/issues/626)):
  - Commentary remembers the match: a second try, a hat-trick, the lead changing hands, two tries in a row, a close margin late, a long scoreless spell. A try, a clean break, a sin bin or a penalty stays on the strip for 1.2 s; routine lines no longer push it off.
  - Forwards are drawn bigger than outside backs, heights vary, and all eleven head styles turn up. Players wear a number (their place on the team sheet) and real sleeve cuffs. A fending carrier keeps striding. Players in existing saves may change look once.
  - The camera leaves room ahead of the ball carrier, picks its zoom back up 3 s after a pinch, and no longer streaks at the start of a half. The ball spins and its shadow follows its height; players cast a shadow that matches the stadium light.
  - A coach call paying off shows `COACH'S CALL!` over the player and sounds; the COACH badge pulses when a held call suits the moment; the match holds at ×1 while the tray is open.
  - Full time counts the score up and shows possession, line breaks and tries on the card. Golden point announces itself, and a final or a derby is tagged in the score bug.
  - The match draws with less work each frame: the player frame cache holds 768 frames and the team rings are painted once.

- Match watchability, wave 3 ([PR](https://github.com/ch-leon/nrl-sim/pull/676), [tracker](https://github.com/ch-leon/nrl-sim/issues/626)):
  - A referee trails the ruck and signals tries and penalties; corner flags, benches with the interchange players seated, and a sin bin with a yellow card over the man in it.
  - The crowd is drawn at the players' scale and fills the near terraces. It groans at a try against and a missed kick, looks up at a bomb, rises at kick-off and full time, waves flags on a home try and runs a Mexican wave.
  - A scoreboard on the grandstand roof shows the score and flashes after one; floodlights come on bank by bank at dusk and night kick-offs.
  - Body language: the defensive line gets ready at the play-the-ball; tired players run hunched and stand hands-on-knees; hands on head after a knock-on or a missed goal; team-mates gather round a try scorer; long hair and shorts hems move with the stride.
  - Ten more traits show when they fire (Offload King, Jets, Last Line, Pickpocket, Poacher, Brick Wall, Hothead, Razzle Dazzle, Gambler, Workhorse), and each player page says what to look for.

- Match watchability, wave 4 ([PR](https://github.com/ch-leon/nrl-sim/pull/681), [tracker](https://github.com/ch-leon/nrl-sim/issues/626)):
  - Tackles look like what happened: a wrap from the front, a drag from the side, an ankle tap from behind, a front-on stop for a big hit, and a defender spun off on a bust.
  - The goal kicker has a routine: ball on the tee, steps back, a look at the posts, a breath, then the run-up.
  - At half-time and full time both sides walk off and fade behind the card, winners celebrating and losers head-down; before golden point each side huddles, then spreads.
  - The men under a bomb tip their heads back to watch it.
  - The referee no longer darts when the ball changes hands.
  - Follow-ups ([PR](https://github.com/ch-leon/nrl-sim/pull/685), [issue](https://github.com/ch-leon/nrl-sim/issues/682)): the referee glides through the play-the-ball instead of stepping as the ball reaches the dummy half, and the walk-off at half-time stands still under a pause.

- Defenders other than the markers must physically retreat 10m (or to their goal line) after each ruck before they can rejoin the defence, including after quick heels, handovers, sin bins and substitutions ([PR](https://github.com/ch-leon/nrl-sim/pull/677), [evidence](../specs/625-retreat-validation.md)).

- Ruck markers line up square with the play-the-ball, one behind the other in both attacking directions, with room between bodies ([PR](https://github.com/ch-leon/nrl-sim/pull/621), [spec](../specs/618-marker-alignment.md)).

- Kick catches and loose-ball pickups carry explicit commentary detail, so a kick scooped up on its first grounded tick is called a pickup ([PR](https://github.com/ch-leon/nrl-sim/pull/620)).

- A touch and motion polish pass over the menus and the match screen. Controls
  show a press under the finger and hover fills no longer stick after a tap; a
  sheet that replaces a sheet opens without replaying its entrance; dialogs and
  the ▾ menu ease in; motion runs on shared tokens and reduced motion keeps the
  fades without the travel. A double tap no longer signs two players or upgrades
  twice, arming SKIP no longer moves the speed pill, and the coach tray ignores
  taps for a moment after its tiles move. The bank flashes the week's net
  direction, money reads one way on every screen, the League sheet follows the
  week, long lists show there is more below, and the dock's tabs hold their
  place ([issue](https://github.com/ch-leon/nrl-sim/issues/596)).

- The finance testing model has headless salary, fee, income and cap quotes,
  a versioned contract and a reproducible opening-roster inventory
  ([PR #595](https://github.com/ch-leon/nrl-sim/pull/595)). New careers now use
  the cash and cap split described above.

- The original isolated developer regional prototype includes a cross-division
  Open Cup, with a saved deterministic draw, implicit byes, profile-based dates,
  a neutral final and a finite seeded tie decider. Existing match/result hooks
  draw each later round before the week settles, so a cup that is still going is
  not forfeited or withdrawn. They expose stable sporting outcomes for later
  settlement; there are no prototype prize payments or normal event offers
  ([issue](https://github.com/ch-leon/nrl-sim/issues/575)).

- Isolated developer competition careers can construct AU or UK regional worlds
  from authored division counts, schedules and finals dates, with persistent
  squads, one club registry, division ladders and per-tier rival development.
  Format 27 validates saved membership and retains supported originals. The
  prototype has three divisions of eight; alternate sizes and finals series use
  the same runtime. Normal entry, finance and promotion remain downstream
  ([issue](https://github.com/ch-leon/nrl-sim/issues/573)).

- An isolated developer competition calendar separates slots from competition
  rounds, guards watch/skip/worker results and honours against duplicate delivery,
  preserves held-match recovery, and tracks elapsed intervals. A competition that
  can never finish, or a background result that fails to land, is closed and
  logged so the week still advances; loading a save already in that state
  applies the same closure. It pauses for next-season setup through the existing
  hook registry. Default and dormant careers retain their current flow; normal
  competition entry and finance remain separate work
  ([PR](https://github.com/ch-leon/nrl-sim/pull/587)).

- Save format 25 stores optional, versioned competition rule/prize snapshots and
  stable fixture identities with strict import validation. Supported v24 careers
  upgrade without changing their people or league format, retaining their original
  save; the pre-v24 restart/export policy stays in place. This is dormant metadata
  for subsequent calendar work, not an enabled multi-competition career
  ([PR](https://github.com/ch-leon/nrl-sim/pull/586)).

- [Match big moments](../specs/match-big-moments.md) ([release issue #588](https://github.com/ch-leon/nrl-sim/issues/588)): distinct punt/grubber/drop-kick motion at the actual release, high-take landings with grounded shadows, and scored tries that flow through grounding, recovery and individual reactions. The new snapshot fields describe presentation only; the original seeded match behavior is preserved.

- [Match transition polish](../specs/match-animation-transitions.md) ([release issue #588](https://github.com/ch-leon/nrl-sim/issues/588)): catches keep their running stride while tucking the ball; tackled carriers rise into the play-the-ball; dummy-half pickup and pass follow the real ball timing. The approved short limbs and sim outcomes are preserved.

- The contact-study preview opens with Current and Prototype visible together, sharing playback and scenario controls; phone layouts stack the comparison panels. Updated tackles use close torso contact, short bent arms, impact compression and firmer landings. Tackle legs now keep their standing reach: boots slide in with the hips and knees fold through the landing instead of stretching between fixed feet and moving bodies.

- [Match character art and contact animations](../specs/match-art-prototype.md) ([release PR and verification](https://github.com/ch-leon/nrl-sim/pull/584)): larger heads and stable identities in career matches and the match lab; running catches, close body contact, short bent arms and sim-driven group tackles, breaks and steals. Join/result timing survives replay and faster playback. The approved tackle-leg correction keeps the lowered stance, bounded legs and boots moving with the hips. `/#artlab` retains the earlier-art comparison and eleven-head workbench. Existing hair/colour assignments and current save formats are preserved. The [original handover](../handoffs/match-art-playable-build.md) retains pre-release provenance; the release PR records the tested candidate, independent review and deployed build.

- Squad players earn XP from matches, moments and weekly training; levels auto-spend banked points by focus within fixed ceilings. Training buildings give a generic, capped XP boost with no adjacency effect, and the player page shows plain XP progress ([PR](https://github.com/ch-leon/nrl-sim/pull/568)).

- Rival players grow their shown stats toward fixed ceilings by age, veterans still decline, and the league anchor keeps average strength steady ([PR](https://github.com/ch-leon/nrl-sim/pull/567)).

- Arriving juniors gain +2 potential ceiling points per shown stat per Academy level (up to +6 at level 3); existing players keep their ceilings ([PR](https://github.com/ch-leon/nrl-sim/pull/566)).

- Offloads lean two-thirds on Strength and one-third on Handling; one existing trait is marked as the headline, with Offload King first for forwards ([PR](https://github.com/ch-leon/nrl-sim/pull/564)).

- Every player has fixed potential ceilings on their four shown stats, with more headroom for younger players. A plain Potential star line replaces the career projection; existing format-24 careers backfill ceilings deterministically ([PR](https://github.com/ch-leon/nrl-sim/pull/565)).

- Players show four stats for their position group; overall averages those four, with half-step rating stars beside it. Hidden off-role stats start low and stay fixed ([issue](https://github.com/ch-leon/nrl-sim/issues/537)).

- Handling and Kicking replace Skill in matches, training and player stats. New careers use save format 24; older careers need a new start and their original files remain available for recovery ([issue](https://github.com/ch-leon/nrl-sim/issues/536)).

- Live-match recovery resumes only with a matching engine identity and rules. Updates restart the affected fixture from kick-off with a one-time explanation, keeping the career and once-only week effects; exports and developer careers follow the same policy ([issue](https://github.com/ch-leon/nrl-sim/issues/524)).

- Career loads and imports validate nested players, facilities and selections. Missing or duplicate selections use explicit deterministic repairs, with a warning and retained originals; invalid imports leave the existing career intact ([PR](https://github.com/ch-leon/nrl-sim/pull/532), [repair rules](../specs/save-validation.md)).

- Unreadable and newer-version careers stay visible in their slots, with Export original to recover the exact saved file. Automatic saves cannot replace them; Start over and Delete require confirmation. Older save originals are kept before an upgrade is written, with each recovery copy available to export on the title screen ([PR](https://github.com/ch-leon/nrl-sim/pull/530)).

- Labs is now Developer settings (still `?labs=1`). It can open the Office screens early on this browser only. It can also set up a separate playtest career with a Direct attack coach hired and Block play bought and picked, so you can call it in the first match. Return to my career puts your own career back exactly as it was. Reset all turns everything off ([issue](https://github.com/ch-leon/nrl-sim/issues/519)).

- Anonymous analytics, ready for the PostHog EU token: once the title screen is done, a build given the token sends a handful of anonymous events (career started, match result and difficulty, season finished, dock tab views; push, pop-up and email sign-up events wait for those features). No cookies or browser storage, no person profiles, no names or save data; off in dev, tests, the match lab and Labs, and the game plays the same when PostHog is unreachable. The Pages build had no token at the time, so it sent nothing; since 11 Dec 2026 every build has the token and is tagged with its environment (see the first entry under Recently added) ([PR](https://github.com/ch-leon/nrl-sim/pull/518)).

- Call a set play from the match: with the ball, the COACH tray shows the plays you took in (three at most) under the calls, each with its weakest man's footy IQ; a tapped play runs at the next play-the-ball and the tag over COACH says what came of it. Clubs with no playbook see today's tray ([PR](https://github.com/ch-leon/nrl-sim/pull/517)).

- Normal and Hard rivals counter your last three league plans; Easy keeps its existing squad style. Player-match scouting shows the same habit-based plan as kick-off. Old saves start with no plan history ([PR](https://github.com/ch-leon/nrl-sim/pull/511)).

- UK home towns start a 12-club English-style league with invented clubs and players, 22 rounds, local match vocabulary and a seaside season-end trip. Other countries and old saves keep the AU league; the UK content loads only when needed ([PR](https://github.com/ch-leon/nrl-sim/pull/509)).

- Counter moments get varied, rate-limited live commentary; losses can explain an unfavourable plan matchup with an out-schemed reason and a plan action ([PR](https://github.com/ch-leon/nrl-sim/pull/512)).

- Plan buttons show squad-fit stars and a named contributor; pre-match scouting uses the selected rival nine and shows counters, and half-time shows breaks, kicks and errors against style guides ([PR](https://github.com/ch-leon/nrl-sim/pull/510)).

- Tight tactics now describe forward carries and offloads throughout the plan sheets and guides; old saves keep their plan ([PR](https://github.com/ch-leon/nrl-sim/pull/507)).

- Two pre-season trial weeks in new careers: try a lineup, earn a small home gate, then start round 1 with a clean ladder. Existing saves keep their season shape ([PR](https://github.com/ch-leon/nrl-sim/pull/508)).

- Plans now counter each other by default, with squad fit and offload-heavy Tight for strong packs ([PR](https://github.com/ch-leon/nrl-sim/pull/506); see `docs/status/2026-11-counters.md`).

- New careers arrive as an expansion club: the football manager introduces the club, bank and first-year board goals before the grounds; News and the first season review carry the same framing ([PR](https://github.com/ch-leon/nrl-sim/pull/504)).

- Compressed counters pack middle tackles against Tight and leave edge overlaps for Expansive, behind an off switch; normal matches are unchanged ([PR](https://github.com/ch-leon/nrl-sim/pull/503)).

- Listed home towns now choose the nearest fictional derby rival: a board target, guide News before the fixture, result News afterwards, and a Derby tag on Club home ([PR](https://github.com/ch-leon/nrl-sim/pull/505)). Old saves and free-text towns keep their existing objectives.

- Rush counters use carrier/defence fit, kick space and rushed All-out offload spills behind an off switch; normal matches are unchanged ([PR](https://github.com/ch-leon/nrl-sim/pull/502)).

- Slide matchup mechanics for Expansive, Kick-chase, Tight and All-out are implemented behind an off switch; normal matches are unchanged ([PR](https://github.com/ch-leon/nrl-sim/pull/501)).

- Finance opens after the first home game, Staff & Board at round 4 and Contracts at round 12. Office explains locked tiles; HUD and warning links stay available ([PR](https://github.com/ch-leon/nrl-sim/pull/498)).

- Club home’s “Coach says” gives one practical next step; the weekly summary shares the same suggestion ([PR](https://github.com/ch-leon/nrl-sim/pull/499)).

- New careers open facilities through season one, with a veteran setup skip and a confirmed Settings skip; old saves keep everything open ([PR](https://github.com/ch-leon/nrl-sim/pull/497)).

- Fictional football manager Mick Dorney gives the tutorial, first-visit hints, weekly summary, coach News and seven event cards one voice and pixel portrait ([PR](https://github.com/ch-leon/nrl-sim/pull/494)).

- Optional coach name at new-game setup; the first tutorial bubble and board objectives address you by name, with “Coach” for unnamed careers ([PR](https://github.com/ch-leon/nrl-sim/pull/491)).

Newest first; merge dates in UTC.

- Difficulty descriptions and a first-career Easy hint at setup ([PR](https://github.com/ch-leon/nrl-sim/pull/493)); Normal remains the default.
- Own-style attack and defence fit can influence contact contests behind a switch that defaults off ([PR](https://github.com/ch-leon/nrl-sim/pull/495)); plan changes select the new fits, 4 Nov
- Grind is now named Tight; pack-fit offloads are available behind a switch that defaults off ([PR](https://github.com/ch-leon/nrl-sim/pull/473)), 4 Nov
- Recruit shortlist of four with an affordable Coach’s pick and Show all ([PR](https://github.com/ch-leon/nrl-sim/pull/492)), 4 Nov
- Club home always shows cash runway in weeks, or “covering costs” ([PR](https://github.com/ch-leon/nrl-sim/pull/490)), 4 Nov
- Offline Australia and New Zealand home-town setup, editable club and ground names ([PR](https://github.com/ch-leon/nrl-sim/pull/496)), 4 Nov

- CI test fixes ([PR](https://github.com/ch-leon/nrl-sim/pull/442)), 1 Nov
- Steady tackle count ([PR](https://github.com/ch-leon/nrl-sim/pull/440)), 31 Oct
- Coach calls clarity and page ([PR](https://github.com/ch-leon/nrl-sim/pull/441)), 31 Oct
- Tackle count, easier Labs swipes ([PR](https://github.com/ch-leon/nrl-sim/pull/439)), 31 Oct
- Labs panel, Retro Bowl-style controls ([PR](https://github.com/ch-leon/nrl-sim/pull/438)), 30 Oct
- Coach-tray captions, iOS install hint ([PR](https://github.com/ch-leon/nrl-sim/pull/437)), 29 Oct
- Upright menus ([PR](https://github.com/ch-leon/nrl-sim/pull/436)), 29 Oct
- Play-test fixes ([PR](https://github.com/ch-leon/nrl-sim/pull/435)), 28 Oct
- Kick contests ([PR](https://github.com/ch-leon/nrl-sim/pull/430)), 28 Oct
- In a League career, the Guide now gives the costs to build and upgrade a Grandstand, shows staff appointment fees and explains what played matches and finals pay.
- In a developer career, a toast names your match if the calendar records it as a forfeit after the result fails to register.
- Rare signing cards in Card week now read “Five-Eighth off the market” and show the Rare label on the card face.
- A played Match Booster expires at season close or if its match is withdrawn, forfeited or removed from the calendar.
- On small screens, dock tabs stay readable beside long opponents, Lineup keeps the fitness count and plan in view, and long player names leave room for History and Contracts actions.
- **Retired Classic saves.** Settings keeps every retired save available to export or delete, even after you start a League career in the same slot. Importing a Classic file shows the retirement message.
- Loading a career keeps its Open Cup prizes and winning squads intact. Saves can now also record a competition salary-cap award for a future season.
- Facility upgrades now add one unit a week, supporters give one Snag per 400, and first Championship and Premier titles pay $50,000 and $75,000. Past prizes stay on the books.
- Finance sells one salary cap upgrade per season from the Championship onwards. Drills cost 25% more in the Championship and 50% more in Premier, rounded up.

- Renew named sponsors with Snags each season and spend Protein on a Squad camp for two League or finals matches.
