import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bus } from '../../src/core/events';
import { createNewGame } from '../../src/core/state';
import { commentaryClipFor, commentaryClips } from '../../src/fx/commentaryClips';
import { VoiceCommentary, unlockPhoneVoice } from '../../src/fx/voiceCommentary';
import { lineKey } from '../../src/match/view/commentary';
import lines from '../../scripts/commentary-lines.json';

let player: VoiceCommentary | undefined;
let volume: number;
let end: () => void;
const stop = vi.fn();
const durations: Record<string, number> = { 'forty-twenty': 2.8 };
const audio = {
  get commentaryVolume() { return volume; },
  loadCommentaryClip: vi.fn(async (url: string, _signal: AbortSignal) => {
    const id = url.slice(url.lastIndexOf('/') + 1, -4);
    return { id, duration: durations[id] ?? 2 } as unknown as AudioBuffer;
  }),
  playCommentaryClip: vi.fn((_buffer: AudioBuffer, onEnd: () => void) => { end = onEnd; return stop; }),
  duckCrowdForCommentary: vi.fn(),
  onStalled: () => () => {},
};

beforeEach(() => {
  volume = 0.8;
  vi.clearAllMocks();
  vi.useFakeTimers();
  vi.stubGlobal('document', new EventTarget());
  vi.stubGlobal('window', new EventTarget());
});

afterEach(() => {
  player?.destroy();
  player = undefined;
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

async function stock(): Promise<VoiceCommentary> {
  player = new VoiceCommentary('stock', audio);
  await Promise.resolve(); // The buffer loads are ready before we offer the first line.
  return player;
}

function playedIds(): string[] {
  return audio.playCommentaryClip.mock.calls.map(([buffer]) => (buffer as AudioBuffer & { id: string }).id);
}

describe('spoken commentary', () => {
  it('maps each recording to its script and routes the actual ticker variants', () => {
    expect(commentaryClips.map(clip => clip.id).sort()).toEqual(Object.keys(lines).sort());
    const mapping = {
      try: 'try', 'try:bonus': 'bonus-try', 'line-break': 'line-break', 'big-hit': 'big-hit',
      'fresh-impact:carry': 'fresh-impact', 'fresh-impact:tackle': 'fresh-impact',
      penalty: 'penalty', 'penalty:offside': 'penalty', 'penalty:high': 'penalty', 'penalty:recalled': 'penalty-recalled',
      'sin-bin': 'sin-bin', 'sin-bin:high': 'sin-bin', 'sin-bin:professional': 'sin-bin',
      'sin-bin:repeat': 'sin-bin', 'sin-bin:offside': 'sin-bin', '40-20': 'forty-twenty',
      'touch:kick': 'kick-for-touch', 'field-goal:good': 'field-goal', 'golden-point': 'golden-point',
      'half-time:lead': 'half-time', 'half-time:level': 'half-time', 'full-time:win': 'full-time-win',
      'full-time:draw': 'full-time-draw', 'full-time:golden-point': 'full-time-golden-point',
      'held-up': 'held-up', 'goal-line-stand': 'goal-line-stand', 'tackle:try-saver': 'try-saver', 'tackle:ankle-tap': 'try-saver',
      'signature-play': 'signature-play',
    };
    for (const [key, id] of Object.entries(mapping)) expect(commentaryClipFor(key)?.id, key).toBe(id);
    const halfBreak = lineKey({ tick: 1, kind: 'line-break', detail: 'half', text: '' }, false);
    expect(commentaryClipFor(halfBreak)).toBeUndefined();
    expect(commentaryClipFor('tackle')).toBeUndefined();
    expect(commentaryClipFor('field-goal:missed')).toBeUndefined();
  });

  it('drops unloaded and stale calls, and preempts for the biggest moment in a frame', async () => {
    const voice = new VoiceCommentary('stock', audio);
    player = voice;
    expect(audio.loadCommentaryClip).toHaveBeenCalledTimes(20);
    voice.offer('try', 'Try!');
    voice.flush();
    expect(playedIds()).toEqual([]);
    await Promise.resolve();
    voice.offer('line-break', 'Clean through!');
    voice.flush();
    expect(playedIds()).toEqual(['line-break']);
    voice.setSpeed(4);
    expect(stop).toHaveBeenCalledOnce();
    voice.offer('big-hit', 'Big shot!');
    voice.flush();
    voice.offer('40-20', 'What a kick!');
    voice.flush();
    expect(playedIds()).toEqual(['line-break', 'forty-twenty']);
    voice.setSpeed(8);
    voice.offer('40-20', 'What a kick!');
    voice.flush();
    expect(playedIds()).toEqual(['line-break', 'forty-twenty']);
    voice.offer('try', 'Try!');
    voice.flush();
    voice.offer('sin-bin', 'Off to the bin!');
    voice.offer('full-time:win', 'Full time!');
    voice.offer('half-time:level', 'All square at the break.');
    voice.flush();
    expect(playedIds()).toEqual(['line-break', 'forty-twenty', 'try', 'full-time-win']);
    expect(stop).toHaveBeenCalledTimes(3);
    end();
    expect(audio.duckCrowdForCommentary).toHaveBeenLastCalledWith(false);
    voice.flush();
    expect(playedIds()).toHaveLength(4);
  });

  it('keeps mute silent and restores the crowd on mute, page hide, and timeout', async () => {
    const state = createNewGame('Voice FC', 981);
    const voice = await stock();
    volume = 0;
    voice.offer('try', 'Try!');
    voice.flush();
    expect(playedIds()).toEqual([]);
    volume = 0.8;
    voice.offer('try', 'Try!');
    voice.flush();
    expect(audio.duckCrowdForCommentary).toHaveBeenLastCalledWith(true);
    volume = 0;
    bus.emit('state:changed', state);
    expect(audio.duckCrowdForCommentary).toHaveBeenLastCalledWith(false);
    volume = 0.8;
    voice.offer('try', 'Try!');
    voice.flush();
    window.dispatchEvent(new Event('pagehide'));
    expect(audio.duckCrowdForCommentary).toHaveBeenLastCalledWith(false);
    voice.offer('try', 'Try!');
    voice.flush();
    vi.runAllTimers();
    expect(audio.duckCrowdForCommentary).toHaveBeenLastCalledWith(false);
    expect(stop).toHaveBeenCalledTimes(3);
  });

  it('unlocks phone speech from a gesture and uses the asynchronously available Australian voice', () => {
    let utterance: SpeechSynthesisUtterance | undefined;
    const au = { lang: 'en-AU' };
    const getVoices = vi.fn().mockReturnValueOnce([]).mockReturnValue([{ lang: 'en-US' }, au]);
    const synth = {
      speaking: true, pending: false, getVoices,
      speak: vi.fn((words: SpeechSynthesisUtterance) => { utterance = words; }),
      cancel: vi.fn(),
    };
    vi.stubGlobal('speechSynthesis', synth);
    vi.stubGlobal('SpeechSynthesisUtterance', class { constructor(readonly text: string) {} });
    const voice = new VoiceCommentary('phone', audio);
    player = voice;
    voice.offer('try', 'Try!');
    voice.flush();
    expect(synth.speak).not.toHaveBeenCalled();
    unlockPhoneVoice();
    expect(utterance?.volume).toBe(0);
    utterance?.onstart?.call(utterance, {} as SpeechSynthesisEvent);
    voice.offer('try', 'Marlow slams it down!');
    voice.flush();
    expect(utterance).toMatchObject({ text: 'Marlow slams it down!', voice: au, volume: 0.8, lang: 'en-AU' });
    expect(audio.loadCommentaryClip).not.toHaveBeenCalled();
    expect(audio.duckCrowdForCommentary).toHaveBeenLastCalledWith(true);
    volume = 0;
    bus.emit('state:changed', createNewGame('Voice FC', 981));
    expect(synth.cancel).toHaveBeenCalledOnce();
    expect(audio.duckCrowdForCommentary).toHaveBeenLastCalledWith(false);
  });
});
