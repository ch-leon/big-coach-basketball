import type { Browser, BrowserContext, Page } from 'playwright-core';

interface BrowserState {
  browserConnected: boolean;
  pageClosed: boolean | null;
  browserContexts: number;
}

interface FailureDetail extends BrowserState {
  outcome?: 'browser-disconnect' | 'early-close';
  kind: string;
  step: string;
  message: string;
}

interface MemorySnapshot {
  nodeRssBytes: number;
  hostFreeBytes: number;
  hostTotalBytes: number;
}

interface DrillsReport {
  problems: string[];
  failure?: FailureDetail & {
    memoryAtStart: MemorySnapshot;
    memoryAtFailure: MemorySnapshot;
    events: { name: string; step: string; elapsedMs: number; cleaningUp: boolean }[];
    screenshotError?: string;
  };
  operationFailure?: FailureDetail & { memoryAtFailure: MemorySnapshot };
  cleanupError?: string;
  reportWriteError?: string;
  afterCleanup?: BrowserState;
}

export function withDrillDiagnostics(
  browser: Browser,
  viewport: { width: number; height: number },
  rec: DrillsReport,
  screenshot: (page: Page, name: string, options?: { animated: boolean }) => Promise<unknown>,
  check: (options: {
    ctx: BrowserContext;
    openPage(): Promise<Page>;
    step(name: string): void;
    problem(...problems: string[]): void;
    shot(name: string, options?: { animated: boolean }): Promise<void>;
  }) => Promise<void>,
  persistFailure?: () => void,
): Promise<void>;
