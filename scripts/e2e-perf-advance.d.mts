interface MatchWorkerTiming {
  role: 'match-background' | 'match-skip';
  firstRequest: boolean;
  postToResponseMs: number | null;
  scheduledThrottleMs: number | null;
  observedThrottleMs: number | null;
}

interface AdvanceProfile {
  stop: { kind: string; title?: string };
  workers: MatchWorkerTiming[];
  longTasks: { count: number; totalMs: number; longestMs: number } | null;
  storage: { calls: number; elapsedMs: number };
}

export interface AdvanceProbe {
  start(): void;
  end(): void;
  read(longTasks?: [number, number][]): AdvanceProfile | null;
}

export function installAdvanceProfile(throttle: number): void;
export function advanceProfileMarkdown(advances: {
  moment: string; elapsedMs: number; weeks: number; promptMs: number; profile: AdvanceProfile | null;
}[]): string[];
