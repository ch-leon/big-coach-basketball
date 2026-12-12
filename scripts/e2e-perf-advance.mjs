// Playwright serializes this function as a browser init script. Keep its
// helpers and state inside it so the probe runs without imports in the page.
export function installAdvanceProfile(throttle) {
  let current;
  const active = () => current?.end === null ? current : null;
  const round = (ms) => Math.round(ms * 10) / 10;
  const toastNodes = () => [...document.querySelectorAll('.nrl-toast-lane .nrl-toast-text')];

  // The advance outcome is posted to the toast lane even while Week Start
  // hides it. Only keep game-authored decision and opportunity titles.
  function stopReason(text) {
    if (/^Advanced (?:\d+ weeks|to finals|to season end)\.$/.test(text)) return { kind: 'target' };
    const detail = /^Stopped after \d+ weeks?: (.+)$/.exec(text)?.[1];
    if (!detail) return null;
    const decision = /^Decision needed: (.+)\.$/.exec(detail)?.[1];
    if (decision) return { kind: 'decision', title: decision };
    const deadlines = [...detail.matchAll(/(?:^|\. )(.+?): (?:entries close this week|the offer lapses this week)\./g)];
    if (deadlines.length) return { kind: 'event-deadline', title: deadlines.map(([, title]) => title).join(', ') };
    if (detail.startsWith('Regular starter injured: ')) return { kind: 'injury' };
    if (/(?:contract expired\)\.|contract is up in \d+ weeks?\.)$/.test(detail)) return { kind: 'contract' };
    if (/^(?:Forced sales?: |Balance below the fire-sale floor|Club has gone into debt\.)/.test(detail)) return { kind: 'bankruptcy' };
    if (detail.startsWith('No fit players')) return { kind: 'forfeit' };
    if (detail === 'Choose a league for next season before advancing.') return { kind: 'choice-required' };
    return { kind: 'stopped' };
  }

  function longTaskSummary(longTasks, from, to) {
    let count = 0, totalMs = 0, longestMs = 0;
    for (const [start, duration] of longTasks) {
      const overlap = Math.min(to, start + duration) - Math.max(from, start);
      if (overlap <= 0) continue;
      count++;
      totalMs += overlap;
      longestMs = Math.max(longestMs, overlap);
    }
    return { count, totalMs: round(totalMs), longestMs: round(longestMs) };
  }

  window.__nrlAdvanceProfile = {
    start() {
      const existing = new Set(toastNodes());
      current = { start: performance.now(), end: null, existing, workers: [], storageCalls: 0, storageMs: 0 };
    },
    end() {
      if (active()) current.end = performance.now();
    },
    read(longTasks) {
      const sample = current;
      current = null;
      if (sample?.end == null) return null;
      let stop;
      for (const node of toastNodes().reverse()) {
        if (sample.existing.has(node)) continue;
        stop = stopReason(node.textContent?.trim() ?? '');
        if (stop) break;
      }
      return {
        stop: stop ?? { kind: 'unknown' },
        workers: sample.workers,
        longTasks: longTasks ? longTaskSummary(longTasks, sample.start, sample.end) : null,
        storage: { calls: sample.storageCalls, elapsedMs: round(sample.storageMs) },
      };
    },
  };

  const Base = window.Worker;
  const delayed = throttle > 1;
  if (Base) window.Worker = class extends Base {
    #role;
    #requests;
    #lastPost;
    #hasPosted = false;

    constructor(url, options) {
      super(url, options);
      this.#role = /^(match-background|match-skip)(?:--field-\d+)?$/.exec(options?.name)?.[1];
      if (this.#role) this.#requests = [];
    }

    postMessage(...args) {
      const posted = delayed || this.#requests ? performance.now() : null;
      if (delayed) this.#lastPost = posted;
      super.postMessage(...args);
      if (!this.#requests) return;
      const sample = active();
      const timing = sample && {
        role: this.#role, firstRequest: !this.#hasPosted,
        postToResponseMs: null, scheduledThrottleMs: null, observedThrottleMs: null,
      };
      this.#requests.push(timing ? { sample, posted, timing } : null);
      if (timing) sample.workers.push(timing);
      this.#hasPosted = true;
    }

    set onmessage(fn) {
      if (!delayed && !this.#requests) { super.onmessage = fn; return; }
      super.onmessage = fn && ((event) => {
        const received = performance.now();
        // Requests on a match lane are answered in FIFO order. The separate
        // legacy throttle still uses the latest post on this worker.
        const request = this.#requests?.shift();
        const timing = request && request.sample === active() ? request.timing : null;
        const delay = delayed ? (received - (this.#lastPost ?? performance.now())) * (throttle - 1) : 0;
        if (timing) {
          timing.postToResponseMs = round(received - request.posted);
          timing.scheduledThrottleMs = round(delay);
        }
        if (!delayed) {
          if (timing) timing.observedThrottleMs = 0;
          fn.call(this, event);
          return;
        }
        const scheduled = timing && performance.now();
        setTimeout(() => {
          if (timing && request.sample === active()) timing.observedThrottleMs = round(performance.now() - scheduled);
          fn.call(this, event);
        }, delay);
      });
    }

    get onmessage() { return super.onmessage; }
  };

  const storage = window.Storage?.prototype;
  if (storage) {
    for (const method of ['getItem', 'setItem', 'removeItem']) {
      const original = storage[method];
      storage[method] = function (...args) {
        const sample = active();
        if (!sample) return original.apply(this, args);
        const from = performance.now();
        try {
          return original.apply(this, args);
        } finally {
          sample.storageMs += performance.now() - from;
          sample.storageCalls++;
        }
      };
    }
  }
}

export function advanceProfileMarkdown(advances) {
  if (!advances.length) return [];
  const number = (value) => value ?? 'unavailable';
  const cell = (value) => value.replace(/[\r\n]+/g, ' ').replaceAll('|', '\\|');
  const rows = advances.map(({ moment, elapsedMs, weeks, promptMs, profile }) => {
    const stop = profile?.stop;
    const tasks = profile?.longTasks;
    const storage = profile?.storage;
    const reason = stop?.title ? `${stop.kind} (${cell(stop.title)})` : stop?.kind ?? 'unavailable';
    const replies = profile?.workers.map((w) =>
      `${w.role}${w.firstRequest ? ' (first request)' : ''} ${number(w.postToResponseMs)} / ${number(w.scheduledThrottleMs)} / ${number(w.observedThrottleMs)}`
    ).join('<br>');
    const workers = (replies ?? 'unavailable') || 'none';
    const longTasks = tasks ? `${tasks.count} / ${tasks.totalMs} / ${tasks.longestMs}` : 'unavailable';
    const webStorage = storage ? `${storage.calls} / ${storage.elapsedMs}` : 'unavailable';
    return `| ${moment} | ${elapsedMs} ms | ${weeks} | ${reason} | ${promptMs} ms | ${workers} | ${longTasks} | ${webStorage} |`;
  });
  return [
    '', '### Week advance diagnostics', '',
    '| Advance | Elapsed | Weeks | Stop | Driver prompt checks | Match worker (reply / scheduled delay / observed delay, ms) | Long tasks (count / total ms / longest ms) | Web Storage (calls / ms) |',
    '|---|---:|---:|---|---:|---|---|---|',
    ...rows,
    '',
    'Prompt checks include any prompt taps. Worker reply time measures post to receipt on the page, including delivery. Long-task durations count the part inside the advance. Web Storage measures synchronous API calls.',
    'These timings can overlap. Elapsed time excludes the separate mid-advance tap probe, which can still overlap activity on the page.',
  ];
}
