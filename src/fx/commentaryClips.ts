// The ticker keys and priority for each recording. Scripts and source are in
// docs/specs/voice-commentary-spike.md.
export const commentaryClips = [
  { id: 'try', priority: 2, keys: ['try'] },
  { id: 'bonus-try', priority: 2, keys: ['try:bonus'] },
  { id: 'line-break', priority: 1, keys: ['line-break'] },
  { id: 'big-hit', priority: 1, keys: ['big-hit'] },
  { id: 'fresh-impact', priority: 1, keys: ['fresh-impact:carry', 'fresh-impact:tackle'] },
  { id: 'penalty', priority: 1, keys: ['penalty', 'penalty:offside', 'penalty:high'] },
  { id: 'penalty-recalled', priority: 1, keys: ['penalty:recalled'] },
  { id: 'sin-bin', priority: 2, keys: ['sin-bin', 'sin-bin:high', 'sin-bin:professional', 'sin-bin:repeat', 'sin-bin:offside'] },
  { id: 'forty-twenty', priority: 2, keys: ['40-20'] },
  { id: 'kick-for-touch', priority: 1, keys: ['touch:kick'] },
  { id: 'field-goal', priority: 2, keys: ['field-goal:good'] },
  { id: 'golden-point', priority: 3, keys: ['golden-point'] },
  { id: 'half-time', priority: 3, keys: ['half-time:lead', 'half-time:level'] },
  { id: 'full-time-win', priority: 4, keys: ['full-time:win'] },
  { id: 'full-time-draw', priority: 4, keys: ['full-time:draw'] },
  { id: 'full-time-golden-point', priority: 4, keys: ['full-time:golden-point'] },
  { id: 'held-up', priority: 1, keys: ['held-up'] },
  { id: 'goal-line-stand', priority: 1, keys: ['goal-line-stand'] },
  { id: 'try-saver', priority: 1, keys: ['tackle:try-saver', 'tackle:ankle-tap'] },
  { id: 'signature-play', priority: 1, keys: ['signature-play'] },
] as const;

type Clip = (typeof commentaryClips)[number];
export type CommentaryClipId = Clip['id'];
const byKey = new Map<string, Clip>();
for (const clip of commentaryClips) for (const key of clip.keys) byKey.set(key, clip);

export function commentaryClipFor(key: string): Clip | undefined {
  return byKey.get(key);
}
