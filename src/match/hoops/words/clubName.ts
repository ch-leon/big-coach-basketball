// src/match/hoops/words/clubName.ts — a club's name in its two halves, for where there is
// no room for both: `Coober Pedy Burrowers` is Coober Pedy and the Burrowers. The nickname
// is the last word, bar the clubs whose nickname is two (tests/match/hoops/clubName.test.ts
// checks that every club in clubs.ts comes apart where it should).

const TWO_WORDS: readonly string[] = ['Big Prawns', 'Bin Chickens', 'Road Trains'];

/** `place` and `nickname` are both the whole name when it is one word. */
export function splitClubName(name: string): { place: string; nickname: string } {
  const words = name.trim().split(/\s+/);
  const nick = TWO_WORDS.includes(words.slice(-2).join(' ')) ? 2 : 1;
  if (words.length <= nick) return { place: name, nickname: name };
  return { place: words.slice(0, -nick).join(' '), nickname: words.slice(-nick).join(' ') };
}

export const placeName = (name: string): string => splitClubName(name).place;
/** The nickname on its own; an `FC` keeps the word before it. */
export function clubNickname(name: string): string {
  const { nickname } = splitClubName(name);
  return nickname.length > 3 ? nickname : name.trim().split(/\s+/).slice(-2).join(' ');
}
