// src/match/hoops/words/reportLines.ts — the Monday back page's lines, in the voice of
// docs/hub/tone.md. A line may only say what its list is for, and what its blanks hold:
// everything under `upset` is true of any upset. Team names are plural and take no "the".
// Each list has as many lines as any other of its sort, so two matches running never share one.
import type { Extra, Shape, StoryKind, Turn } from './reportFacts';

/** What the match was, in capitals on the page. Six each. */
export const HEADLINES: Readonly<Record<StoryKind, readonly string[]>> = {
  draw: ['Nobody wins, nobody happy', 'Honours even, tempers less so', 'All that for a draw', 'Split it down the middle', 'Two sides, no winner', 'Call it even'],
  buzzer: ['{hero} at the horn!', '{hero} sinks {losers}', 'Last shot, last laugh', 'Good night from {hero}', '{hero} beats the clock', 'Horn, net, bedlam'],
  upset: ['Nobody picked {winners}', '{losers} fall flat on their faces', 'So much for the form guide', '{winners} pinch one', 'Who let {winners} in?', '{losers}, please explain'],
  comeback: ['{winners} back from the dead', '{losers} let it slip', 'Never leave early', '{winners} get off the canvas', '{losers} blow it', 'Down {down}, still won'],
  overtime: ['{winners} do it the long way', 'Extra time, extra drama', '{winners} outlast {losers}', 'Late one at the office', 'Miss your bus for this one', '{losers} run out of puff'],
  blowout: ['{winners} run riot', '{losers} take a bath', 'Call off the dogs', '{winners} by plenty', 'Avert your eyes, {losers}', 'It was not that close'],
  close: ['{winners} by a whisker', 'Too close for the coach', 'Count it again, {losers}', '{losers} go down swinging', 'Fingernails optional', '{winners} squeak home'],
  seesaw: ['Up, down, {winners}', '{winners} win the see-saw', 'Back and forth, then {winners}', 'Hard to follow, easy to love', 'Your turn, my turn, {winners}', '{winners} have the last say'],
  wire: ['{losers} never in front', '{winners} never behind', 'No way past {winners}', '{winners} never headed', '{losers} chase shadows', 'Catch us if you can'],
  steady: ['{winners} get the job done', '{winners} too good for {losers}', 'Points in the bag for {winners}', '{winners} see off {losers}', 'Tidy work, {winners}', '{losers} come up short'],
};

/** What happened. Four each. */
export const OPENERS: Readonly<Record<StoryKind, readonly string[]>> = {
  draw: ['{winners} and {losers} finished level at {score}, and both coaches looked like they had lost.', 'It ended {score}. {winners} and {losers} shook hands and went looking for someone to blame.', 'Nothing between {winners} and {losers}: {score}, and a very quiet car park.', '{score}. {winners} and {losers} can share the points and the bus home.'],
  buzzer: ['{hero} hit the shot as time ran out and {winners} beat {losers} {score}.', '{losers} needed one more stop. {hero} had other ideas, and {winners} won it {score} on the last shot.', 'One shot left in it, and it was {hero} who hit it: {winners} {score} over {losers}.', '{winners} beat {losers} {score}, and {hero} will be telling people about the last shot until he is ninety.'],
  upset: ['{losers} were the better side on paper. The match was on a court, and {winners} won it {score}.', '{winners} were not meant to win this. They beat {losers} {score} anyway.', 'The form guide had {losers}. It is now lining a budgie cage: {winners} won {score}.', '{losers} came in with the bigger names and went home with the smaller score: {winners}, {score}.'],
  comeback: ['{winners} were {down} down, and won it {score}.', '{losers} led by {down} and still found a way to lose, {score} to {winners}.', 'At {down} up {losers} had one hand on it. {winners} took it off them, {score}.', 'Anyone who left with {winners} {down} behind missed the good bit. They beat {losers} {score}.'],
  overtime: ['It took {overtimes} to split them, and it was {winners} over {losers}, {score}.', '{winners} needed {overtimes} to see off {losers} {score}. The cleaners were not pleased.', 'Level after four quarters, {winners} beat {losers} {score} in {overtimes}.', '{losers} stayed out for {overtimes} and went home with nothing: {winners}, {score}.'],
  blowout: ['{winners} beat {losers} by {margin}, {score}, and it felt like more.', 'It finished {score}. {losers} would like it known that the bus was late.', '{winners} won by {margin}, {score}. {losers} have been told to bring their own towels on Tuesday.', '{score} to {winners}. {losers} will not be watching the replay.'],
  close: ['{margin} in it at the end: {winners} beat {losers} {score}.', '{winners} got home {score}, and {losers} will be thinking about it all week.', 'It was {winners} by {margin}, {score}, and nobody in {losers} colours wanted to talk about it.', '{winners} got past {losers} {score}. The coach has aged a year.'],
  seesaw: ['Neither side could keep hold of it, but {winners} had it when it counted: {score} over {losers}.', '{winners} beat {losers} {score} after swapping the lead all night.', 'They took turns in front until {winners} stopped sharing, {score}.', '{losers} had it, lost it, had it and lost it. {winners} won {score}.'],
  wire: ['{losers} did not lead once. {winners} won {score}.', '{winners} beat {losers} {score} and were never behind.', 'It finished {score} to {winners}, and {losers} never had their noses in front.', '{losers} spent the night trying to get past {winners} and never did: {score}.'],
  steady: ['{winners} beat {losers} {score}, no fuss and not many complaints.', 'A {score} win for {winners}, and {losers} have some homework.', '{winners} did enough to beat {losers} {score}.', '{losers} gave it a go, but {winners} were {margin} better: {score}.'],
};

/** How it went. Four each. */
export const TURNS: Readonly<Record<Turn, readonly string[]>> = {
  run: ['{side} put on {points} in a row {when}, while {other} looked for the plug.', 'The big burst came {when}: {points} straight points for {side}.', '{other} went missing {when} and {side} helped themselves to {points} in a row.', '{side} had a run of {points} without reply {when}. You could hear the other bench blinking.'],
  quarter: ['{side} won the {quarter} {q}, and somebody on the {other} bench kicked an esky.', 'The {quarter} went {q} to {side}.', '{other} will want the {quarter} back: they lost it {q}.', 'The {quarter} belonged to {side}, {q}.'],
  changes: ['The lead changed hands {times} times.', 'It changed hands {times} times, and so did a fair few chips.', 'The lead went back and forth {times} times. The scoreboard kid has asked for a raise.', '{times} times the lead swapped sides, and nobody dared go to the toilet.'],
  half: ['{side} were up {half} at the half.', 'It was {half} to {side} at half-time, oranges and all.', '{side} went to the sheds {half} up on {other}.', '{other} trailed {half} at the long break.'],
  'level-half': ['It was {each} apiece at half-time.', 'They went to the sheds level, {each} all.', 'Half-time came at {each} all, and so did the queue for chips.', 'Nothing in it at the half: {each} each.'],
};

/** The player of the match. Four each. */
export const MEN: Readonly<Record<Shape, readonly string[]>> = {
  scorer: ['{man} was the pick of them with {points}.', '{man} had {points} for {team} and signed a kid\'s cast on the way out.', 'Best on court was {man}, who put {points} on the board.', '{team} can thank {man}: {points}, and he shouted the sausages.'],
  boards: ['{man} had {points} and {rebounds}, and nobody got a look at the ball.', 'If it came off the ring, {man} wanted it: {rebounds}, with {points} on top.', '{man} pulled down {rebounds} for {team} and scored {points}.', 'Best on court was {man}. {rebounds}, {points}, no manners.'],
  passer: ['{man} ran the show with {assists} and {points}.', '{man} handed out {assists} for {team} and kept {points} for himself.', 'Best on court was {man}: {points}, {assists}, and everyone\'s mate.', '{man} had {points} and {assists}, and his team-mates owe him lunch.'],
  thief: ['Check your pockets: {man} had {steals} to go with {points}.', '{man} had {steals} and {points} for {team}. Lock your car.', 'Best on court was {man}, who helped himself to {steals} and {points}.', '{man} came away with {steals} and {points}.'],
  wall: ['{man} had {blocks} and {points}, and shooters have stopped returning his calls.', 'Best on court was {man}: {blocks}, {points} and one very sore hand.', 'Nothing got past {man} without a form. {blocks} for {team}, and {points}.', '{man} sent back {blocks} and scored {points}.'],
};

/** One more thing. Four each. */
export const EXTRAS: Readonly<Record<Extra, readonly string[]>> = {
  dunks: ['{flyer} threw down {dunks} dunks. The ring has asked for the week off.', 'And the ring at the far end is bent, courtesy of {dunks} dunks from {flyer}.', '{flyer} dunked {dunks} times for {club}, and got louder each time.', 'Kids were still copying {flyer} in the car park: {dunks} dunks, all of them rude.'],
  other: ['Nobody had more for {theirs} than {rival}, with {had}.', '{theirs} got {had} from {rival}, who can hold his head up.', '{rival} had {had} for {theirs} and a long shower.', 'For {theirs}, {rival} finished with {had}.'],
  boards: ['{more} won the boards {count}.', 'On the boards it was {count} to {more}.', '{fewer} were beaten {count} for rebounds, and the coach can count.', '{more} out-rebounded {fewer} {count}. Boxing out is free, by the way.'],
  turnovers: ['{more} gave the ball away {most} times, {fewer} only {least}.', '{more} had {most} turnovers. {fewer} had {least}, and said thanks.', 'Butterfingers of the week: {more}, with {most} turnovers to {least}.', 'It did not help {more} to lose the ball {most} times. {fewer} lost it {least}.'],
  threes: ['{more} hit {most} threes to {least}.', 'From long range it was {count} to {more}.', '{more} made {most} from outside. {fewer} made {least}, and kept checking the wind.', '{fewer} hit {least} threes to {most} from {more}.'],
  free: ['{more} made {most} free throws to {least}. {fewer} have views on that.', 'At the line it was {count} to {more}.', '{more} got {most} points at the line, {fewer} {least}.', '{fewer} made {least} free throws to {most}, and the referee left by the side door.'],
  bench: ['The {more} bench outscored the other one {count}.', '{more} got {most} points off the bench, {fewer} {least}.', 'The benches went {count} to {more}, tracksuits and all.', '{fewer} got {least} points from their bench. {more} got {most}.'],
};
