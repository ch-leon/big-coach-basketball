import { pollMatchPlay } from '../../e2e-match-play.mjs';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { confirmStartingLeague, closeWeekSummary, OUT_ROOT, BASE, IPHONE_UA, log, setMatchSpeed, setupStep } from '../common.mjs';

/** The plays the club takes in: wide launch rules (second-man: any but your 20, tackles 1–4), so one is on most sets. */
const PLAYS = ['second-man', 'block-play', 'cut-out-winger'];
/** New-club draw for the first trial, shared across the three phones. */
const CAREER_SEED = 468;
/** Every coach call (CALLS.unlocks, all four levels): a top Coach's Office. */
const ALL_CALLS = ['hit-up', 'hold', 'fresh-legs', 'kickoff-short', 'kickoff-long', 'shift-left', 'shift-right', 'rush', 'offload', 'gang-tackle', 'kick-early', 'run-it', 'grubber', 'take-two', 'tap-go', 'bomb', 'field-goal', 'forty-twenty'];
const SHORT = { 'second-man': 'Second man', 'block-play': 'Block play', 'cut-out-winger': 'Cut-out' };

/** Drive snapshots of one set through the actual tray renderer in iPhone WebKit.
 * Only readiness is controlled; the production DOM, CSS, priorities and tap guard run. */
async function stableCoachCallsProblems(page) {
  return page.evaluate((allCalls) => {
    const sc = window.__nrlGame.scene.getScene('Match');
    const pb = sc.playback, root = document.documentElement;
    const original = { unlocked: sc.unlocked, refusal: pb.callRefusal, text: root.getAttribute('data-text-size'),
      scale: root.style.getPropertyValue('--nrl-text-scale'), getStyle: window.getComputedStyle };
    const defence = ['hold', 'rush', 'gang-tackle'], attack = ['hit-up', 'shift-left', 'shift-right', 'offload'];
    const stable = new Set([...defence, ...attack]);
    const phases = [
      { tackle: 1, on: attack, waiting: { 'kick-early': 'tackles 3–4', 'run-it': 'late in the set' } },
      { tackle: 3, on: [...attack, 'kick-early'], waiting: { 'run-it': 'late in the set' } },
      { tackle: 4, on: [...attack, 'kick-early', 'run-it', 'bomb', 'fresh-legs'], waiting: {} },
      { tackle: 5, on: [...attack.slice(0, 3), 'run-it', 'bomb', 'fresh-legs'], waiting: { offload: 'tackles 1–4' } },
      { tackle: 2, defending: true, on: defence, waiting: { 'fresh-legs': 'no one’s tired yet' } },
      { tackle: 3, defending: true, on: [...defence, 'fresh-legs'], waiting: {} },
    ];
    const problems = [];
    let styleReads = 0;
    window.getComputedStyle = (element, pseudo) => {
      if (element === sc.trayList) styleReads++;
      return original.getStyle.call(window, element, pseudo);
    };
    try {
      for (const unlocked of [original.unlocked, allCalls]) {
        sc.unlocked = unlocked;
        for (const [size, scale] of [['normal', '1'], ['large', '1.15'], ['larger', '1.3']]) {
          if (size === 'normal') root.removeAttribute('data-text-size');
          else root.setAttribute('data-text-size', size);
          root.style.setProperty('--nrl-text-scale', scale);
          const anchors = new Map();
          const readsBefore = styleReads;
          for (const p of phases) {
            const attacking = p.defending ? sc.callSide === 'home' ? 'away' : 'home' : sc.callSide;
            Object.defineProperty(pb, 'inPossession', { configurable: true, value: attacking });
            Object.defineProperty(pb, 'controlTackle', { configurable: true, value: p.tackle - 1 });
            pb.callRefusal = (side, call, play) => call === 'set-play' ? original.refusal.call(pb, side, call, play)
              : p.on.includes(call) ? null : p.waiting[call] ?? 'not available';
            const oldKey = sc.trayKey;
            sc.refreshCallChips();
            const tray = document.querySelector('.nrl-mo-tray'), rect = tray.getBoundingClientRect();
            const label = `${size} ${unlocked === allCalls ? 'full office' : 'new club'} ${p.defending ? 'defend' : 'attack'} ${p.tackle}`;
            if (p.defending && !unlocked.includes('rush')) {
              const firstSetCall = [...tray.querySelectorAll('.nrl-mo-tray-list [data-call]')].find(tile => tile.dataset.call !== 'fresh-legs');
              if (firstSetCall?.dataset.call !== 'hold' || firstSetCall.hasAttribute('data-locked')) problems.push(`${label}: an unlock hint precedes the available Hold`);
            }
            if (tray.scrollHeight > tray.clientHeight + 1) problems.push(`${label}: tray scrolls`);
            if (oldKey && oldKey !== sc.trayKey && !sc.trayTapWaits()) problems.push(`${label}: stale-tap guard released during a tray change`);
            let last = null;
            for (const tile of tray.querySelectorAll('.nrl-mo-tray-list [data-call]')) {
              const r = tile.getBoundingClientRect(), call = tile.dataset.call;
              const center = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
              if (r.height < 43.5 || r.top < rect.top - 1 || r.bottom > rect.bottom + 1 || !tile.contains(center)) problems.push(`${label}: ${call} is small, clipped or covered`);
              if (last && (r.y < last.y - 1 || (Math.abs(r.y - last.y) <= 1 && r.x < last.x - 1))) problems.push(`${label}: ${call} focus order does not follow the grid`);
              last = r;
              if (!stable.has(call)) continue;
              const old = anchors.get(call);
              if (old && (Math.abs(r.x - old.x) > 1 || Math.abs(r.y - old.y) > 1)) problems.push(`${label}: ${call} moved from (${old.x}, ${old.y}) to (${r.x}, ${r.y})`);
              anchors.set(call, r);
            }
          }
          if (styleReads - readsBefore > 1) problems.push(`${size}: recomputed the column breakpoint during live phases`);
        }
      }
      return problems;
    } finally {
      window.getComputedStyle = original.getStyle;
      delete pb.inPossession;
      delete pb.controlTackle;
      delete pb.callRefusal;
      sc.unlocked = original.unlocked;
      if (original.text === null) root.removeAttribute('data-text-size');
      else root.setAttribute('data-text-size', original.text);
      if (original.scale) root.style.setProperty('--nrl-text-scale', original.scale);
      else root.style.removeProperty('--nrl-text-scale');
      sc.trayKey = '';
      sc.refreshCallChips();
    }
  }, ALL_CALLS);
}

/**
 * Today's coach tray, as tags and classes (the shape a club with no playbook must
 * keep, #326 risk 4): the head (title, note), the call-availability note, the list of tiles.
 * Nothing else is in the tray: no Plays section, hidden or not.
 */
// SuperCOOKED 41: the title and the tackle sit together, a dot before them.
const TODAY_TRAY = 'div.nrl-mo-tray.nrl-mo-calls[div.nrl-mo-tray-head[span.nrl-mo-tray-who[span.nrl-mo-tray-title,span.nrl-mo-tray-tackle],span.nrl-mo-tray-note],div.nrl-mo-tray-foot,div.nrl-mo-tray-list]';

/**
 * Set plays on the match screen (#326, phase 3): the coach tray's Plays section at
 * 844×390, 667×375 and 568×320, a new club with and without a playbook.
 *   - No playbook: the tray is today's tray (its tag-and-class shape is TODAY_TRAY,
 *     no tile names a play, the COACH badge never counts plays) — the DOM diff.
 *   - Three plays taken in: with the ball the tray shows a Plays section above the
 *     calls, three 44px tiles on one line with an IQ caption each ("✓ IQ" or
 *     "⚠ Name 49") or the refusal; the section adds at most one line (a small label
 *     and one row of tiles) and the open tray never scrolls, on screen; the badge
 *     counts the plays ("· 1 play"). The same with every call unlocked (a top Coach's
 *     Office): the calls give way to three tiles and the tray still does not scroll.
 *   - The bottom row with the tray shut and the longest badge ("6 calls · 3 plays"):
 *     COACH and playback stay in their corners. The stacked badge keeps COACH's width (#608)
 *     across labels and with the tray open, and the longest
 *     label ("Take the two") is not cut.
 *   - Defending, the section is hidden.
 *   - A tap on a play: its tile lights and the tray shuts a moment later (#608; a tap
 *     inside 300ms of the tiles changing makes no call), the badge names the play, the
 *     call record has it, and once it is run (at the next play-the-ball) the tag over COACH says what
 *     came of it.
 * At ×4 to get through the sets; a minute or two a size.
 */
export async function runMatchPlays(browser, sizes = [[844, 390], [667, 375], [568, 320]]) {
  const started = Date.now();
  const OUT = join(OUT_ROOT, 'webkit', 'match-plays');
  mkdirSync(OUT, { recursive: true });
  let failed = 0;
  for (const [w, h] of sizes) {
    for (const withPlays of [false, true]) {
      const name = `match plays ${w}x${h} ${withPlays ? 'with plays' : 'no playbook'}`;
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, userAgent: IPHONE_UA });
      await ctx.addInitScript(closeWeekSummary);
      await ctx.addInitScript((seed) => {
        const realNow = Date.now;
        Date.now = () => seed;
        window.__restoreMatchPlaysClock = () => {
          Date.now = realNow;
          delete window.__restoreMatchPlaysClock;
        };
      }, CAREER_SEED);
      const page = await ctx.newPage();
      page.setDefaultTimeout(10000);
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      const tag = withPlays ? 'plays' : 'none';
      /** The tray's state now: its shape, the plays shown, the sizes. */
      const read = () => page.evaluate(() => {
        const t = document.querySelector('.nrl-mo-calls');
        const shape = (el) => {
          const me = `${el.tagName.toLowerCase()}${[...el.classList].map((c) => `.${c}`).join('')}`;
          // The list's tiles change with the play; the shape is the frame around them.
          if (el.classList.contains('nrl-mo-tray-list') || el.classList.contains('nrl-mo-tray-plays-list')) return me;
          return el.children.length ? `${me}[${[...el.children].map(shape).join(',')}]` : me;
        };
        const sec = t.querySelector('[data-tray-plays]');
        const shown = !!sec && !sec.hidden && getComputedStyle(sec).display !== 'none';
        const tiles = shown ? [...sec.querySelectorAll('[data-play]')] : [];
        const r = t.getBoundingClientRect();
        const list = t.querySelector('.nrl-mo-tray-list').getBoundingClientRect();
        const callTile = t.querySelector('.nrl-mo-tray-list .nrl-mo-tray-call');
        return {
          shape: shape(t),
          title: t.querySelector('.nrl-mo-tray-title')?.textContent ?? '',
          badge: document.querySelector('.nrl-mo-coach-badge')?.textContent ?? '',
          playNamed: !!document.querySelector('.nrl-match-overlay [data-play], .nrl-mo-tray-play'),
          section: !!sec,
          shown,
          sectionH: shown ? sec.getBoundingClientRect().height : 0,
          tileRow: callTile ? callTile.getBoundingClientRect().height : 44,
          tiles: tiles.map((b) => {
            const br = b.getBoundingClientRect();
            const at = document.elementFromPoint((br.left + br.right) / 2, (br.top + br.bottom) / 2);
            return { play: b.dataset.play, name: b.querySelector('b')?.textContent ?? '', caption: b.querySelector('span')?.textContent ?? '', h: br.height, top: Math.round(br.top), on: !b.disabled, hit: !!at && b.contains(at), clipped: b.querySelector('b').scrollWidth > b.querySelector('b').clientWidth + 1 };
          }),
          tray: { left: r.left, top: r.top, right: r.right, bottom: r.bottom, scrolls: t.scrollHeight > t.clientHeight + 1, listBottom: list.bottom },
          vw: innerWidth, vh: innerHeight,
        };
      });
      const settle = () => page.evaluate(() => Promise.all(document.querySelector('.nrl-mo-calls').getAnimations({ subtree: true }).map((a) => a.finished.catch(() => {}))));
      let halfTimeContinuations = 0;
      const halfTimeCard = () => page.locator('.nrl-mo-plan', { has: page.locator('.nrl-mo-plan-head', { hasText: /^Half-time$/ }) });
      const halfTimePending = async () => (await halfTimeCard().count()) > 0;
      const finished = () => page.evaluate(() => !!document.querySelector('.nrl-mo-final') || window.__nrlGame.scene.getScene('Match').finished);
      const currentTactics = () => page.evaluate(() => { const sc = window.__nrlGame.scene.getScene('Match'); return sc.playback.planFor(sc.callSide); });
      const continueHalfTime = async () => {
        const before = await currentTactics();
        await page.screenshot({ path: join(OUT, `halftime-${tag}-${w}x${h}.png`) });
        // Press the normal Continue only: leave the selected attack and defence untouched.
        await halfTimeCard().locator('.nrl-mo-plan-go').tap();
        await halfTimeCard().waitFor({ state: 'detached', timeout: 5000 });
        if (JSON.stringify(await currentTactics()) !== JSON.stringify(before)) throw new Error('Half-time continuation changed the selected tactics');
        halfTimeContinuations++;
        log(`    ${w}x${h} ${tag}: continued half-time with ${before.attack}/${before.defence}`);
      };
      const openTray = async () => {
        if (await finished()) throw new Error('Match finished before opening the coach tray');
        if (await halfTimePending()) await continueHalfTime();
        if (await page.locator('.nrl-mo-calls[hidden]').count()) await page.locator('.nrl-mo-bar [data-coach]').tap();
        await page.waitForSelector('.nrl-mo-calls:not([hidden])', { timeout: 3000 });
        await settle();
      };
      const shutTray = async () => {
        if (!(await page.locator('.nrl-mo-calls[hidden]').count())) await page.locator('.nrl-mo-bar [data-coach]').tap();
      };
      // A failed tray probe must let play advance before looking again (#1631).
      const waitMatchState = (probe, arg, description, { timeoutMs = 240000, tray = true } = {}) => pollMatchPlay({
        probe: async () => {
          if (tray) await page.evaluate(() => window.__nrlGame.scene.getScene('Match').toggleTray(true));
          const result = await page.evaluate(probe, arg);
          if (tray && !result) await page.evaluate(() => window.__nrlGame.scene.getScene('Match').toggleTray(false));
          return result;
        },
        halfTimePending, continueHalfTime, finished, wait: ms => page.waitForTimeout(ms), timeoutMs, description,
      });
      const waitTitle = (title) => waitMatchState((t) => document.querySelector('.nrl-mo-calls:not([hidden]) .nrl-mo-tray-title')?.textContent === t, title, title);
      const problems = [];
      try {
        await page.goto(BASE);
        await page.waitForSelector('[data-nrl-clubname]');
        await page.evaluate(() => window.__restoreMatchPlaysClock());
        await setupStep(page);
        await page.locator('[data-nrl-start]').tap();
        await confirmStartingLeague(page);
        await page.locator('[data-expansion-work]').tap();
        const skip = page.locator('.nrl-tutorial-skip');
        if (await skip.count()) await skip.tap();
        if (withPlays) {
          // A club that has bought three plays and taken them in (phase 2's Playbook and Lineup do this by tapping; webkit playbook.mjs checks that).
          await page.evaluate((ids) => { const s = window.__nrlState(); s.playbook.owned = [...ids]; s.lineup.plays = [...ids]; }, PLAYS);
        }
        await page.locator('.nrl-dock [data-hud="advance"]').tap();
        for (let i = 0; i < 2; i++) {
          const ask = page.locator('[data-confirm-advance], [data-ask-proceed]');
          if (await ask.count()) await ask.first().tap();
        }
        await page.waitForSelector('.nrl-mo-controls', { timeout: 30000 });
        await page.locator('.nrl-mo-bar [data-coach]').waitFor({ timeout: 30000 });
        await setMatchSpeed(page, 4);
        const atkUnlocked = await page.evaluate(() => [...window.__nrlGame.scene.getScene('Match').unlocked]);
        const sheetPlays = await page.evaluate(() => { const sc = window.__nrlGame.scene.getScene('Match'); return [...sc.playback.playsOf(sc.callSide)]; });
        if (sheetPlays.join(',') !== (withPlays ? PLAYS.join(',') : '')) problems.push(`the match's plays are [${sheetPlays.join(',')}]`);

        await openTray();
        await waitTitle('Your ball');
        if (withPlays) await waitMatchState(() => document.querySelectorAll('[data-tray-plays]:not([hidden]) [data-play]').length > 0, null, 'visible play tiles');
        await settle();
        const atk = await read();
        await page.screenshot({ path: join(OUT, `attacking-${tag}-${w}x${h}.png`) });
        const t = atk.tray;
        if (t.left < -1 || t.top < -1 || t.right > atk.vw + 1 || t.bottom > atk.vh + 1) problems.push('the open tray is off screen');
        if (!withPlays) {
          // The DOM diff: a club with no playbook has today's tray, and nothing names a play.
          if (atk.shape !== TODAY_TRAY) problems.push(`the tray is not today's: ${atk.shape}`);
          if (atk.section || atk.playNamed) problems.push('a club with no playbook has a Plays section or a play tile');
          if (/play/.test(atk.badge)) problems.push(`the badge counts plays: "${atk.badge}"`);
        } else {
          // The frame is today's with the Plays section between the calls and the footer.
          const expected = TODAY_TRAY.replace('div.nrl-mo-tray-list]', 'div.nrl-mo-tray-plays[span.nrl-mo-tray-plays-label,div.nrl-mo-tray-plays-list],div.nrl-mo-tray-list]');
          if (atk.shape !== expected) problems.push(`the tray's frame is ${atk.shape}`);
          if (!atk.shown) problems.push('no Plays section with the ball');
          if (atk.tiles.length !== 3) problems.push(`${atk.tiles.length} play tiles, want 3`);
          if (atk.tiles.map((x) => x.play).join(',') !== PLAYS.join(',')) problems.push(`tiles in the order ${atk.tiles.map((x) => x.play).join(',')}`);
          for (const x of atk.tiles) {
            if (x.h < 44 - 0.5) problems.push(`${x.play} is ${x.h.toFixed(1)}px tall`);
            if (x.name !== SHORT[x.play]) problems.push(`${x.play} reads "${x.name}"`);
            if (x.clipped) problems.push(`${x.play}'s name is cut off`);
            if (!x.hit) problems.push(`${x.play} is covered`);
            if (!x.caption) problems.push(`${x.play} has no caption`);
            else if (x.on && !/^(✓ IQ|⚠ \S+ \d+)$/.test(x.caption)) problems.push(`${x.play} is on but its caption is "${x.caption}"`);
          }
          // One line: every tile on the same row, the section no taller than a label and a row of tiles.
          if (new Set(atk.tiles.map((x) => x.top)).size > 1) problems.push(`the play tiles take ${new Set(atk.tiles.map((x) => x.top)).size} lines`);
          if (atk.sectionH > atk.tileRow + 20) problems.push(`the Plays section is ${atk.sectionH.toFixed(0)}px, more than one line`);
          if (t.scrolls) problems.push('the tray scrolls with three plays');
          const on = atk.tiles.filter((x) => x.on).length;
          const wantBadge = on > 0 ? new RegExp(`${on} play${on === 1 ? '' : 's'}$`) : /./;
          if (!wantBadge.test(atk.badge) && !Object.values(SHORT).includes(atk.badge)) problems.push(`the badge reads "${atk.badge}" with ${on} play(s) on`);
        }

        if (withPlays) {
          // The same moment with every call unlocked (a top Coach's Office): the calls give way to
          // the plays (three tiles, the rest in the footer) and the tray still does not scroll.
          await page.evaluate((all) => { const sc = window.__nrlGame.scene.getScene('Match'); sc.unlocked = all; sc.trayKey = ''; sc.refreshCallChips(); }, ALL_CALLS);
          await settle();
          const full = await read();
          await page.screenshot({ path: join(OUT, `attacking-office3-${w}x${h}.png`) });
          if (full.shown && full.tray.scrolls) problems.push('with every call unlocked the tray scrolls');
          if (full.shown && new Set(full.tiles.map((x) => x.top)).size > 1) problems.push('with every call unlocked the play tiles take more than one line');
          await page.evaluate((all) => { const sc = window.__nrlGame.scene.getScene('Match'); sc.unlocked = all; sc.trayKey = ''; sc.refreshCallChips(); }, atkUnlocked);
        }

        if ((w === 568 && h === 320) || (w === 667 && h === 375)) {
          await settle();
          problems.push(...await stableCoachCallsProblems(page));
        }

        // Measure the corner controls with the longest badge and the tray shut.
        await shutTray();
        const bar = await page.evaluate((longest) => {
          const badge = document.querySelector('.nrl-mo-coach-badge');
          const coach = () => document.querySelector('.nrl-mo-bar [data-coach]').getBoundingClientRect().width;
          // Today's longest badge (a made call's name), to measure COACH against on a narrow phone.
          badge.removeAttribute('data-parts');
          badge.textContent = 'Gang tackle';
          const todayW = coach();
          if (longest) {
            // As renderCoachBadge puts calls and plays: two parts, stacked on a narrow phone.
            const [a, b] = longest.split(' · ');
            const sp = (c, t) => { const e = document.createElement('span'); e.className = c; e.textContent = t; return e; };
            badge.replaceChildren(sp('nrl-mo-badge-calls', a), sp('nrl-mo-badge-sep', ' · '), sp('nrl-mo-badge-plays', b));
            badge.setAttribute('data-parts', '');
          }
          const coachBox = document.querySelector('.nrl-mo-bar [data-coach]').getBoundingClientRect();
          const playbackBox = document.querySelector('.nrl-mo-playback').getBoundingClientRect();
          const out = [];
          const offScreen = (r) => r.left < -1 || r.right > innerWidth + 1 || r.top < -1 || r.bottom > innerHeight + 1;
          if (offScreen(coachBox) || offScreen(playbackBox)) out.push('the control groups extend off screen');
          if (coachBox.right > playbackBox.left) out.push('Coach overlaps playback');
          if (longest && innerWidth <= 720 && coach() > todayW + 1) out.push(`COACH is ${Math.round(coach())}px wide with "${longest}", ${Math.round(todayW)}px with today's longest badge`);
          badge.removeAttribute('data-parts');
          for (const text of ['Their ball', 'No calls', '1 call', 'Take the two']) {
            badge.textContent = text;
            if (Math.abs(coach() - todayW) > 0.5) out.push(`Coach width changed with "${text}"`);
            if (badge.scrollWidth > badge.clientWidth + 1) out.push(`the badge cuts "${text}"`);
          }
          return { out, coachWidth: todayW };
        }, withPlays ? '6 calls · 3 plays' : null);
        problems.push(...bar.out.map((p) => `bottom row: ${p}`));
        await page.screenshot({ path: join(OUT, `bar-${tag}-${w}x${h}.png`) });
        await openTray();
        const openWidth = await page.locator('.nrl-mo-bar [data-coach]').evaluate(el => el.getBoundingClientRect().width);
        if (Math.abs(openWidth - bar.coachWidth) > 0.5) problems.push('bottom row: Coach width changed when the tray opened');

        await waitTitle('Their ball');
        await settle();
        const def = await read();
        await page.screenshot({ path: join(OUT, `defending-${tag}-${w}x${h}.png`) });
        if (def.shown || def.tiles.length) problems.push('the Plays section shows while defending');
        if (!withPlays && def.shape !== TODAY_TRAY) problems.push(`defending, the tray is not today's: ${def.shape}`);
        if (def.tray.scrolls) problems.push('the tray scrolls while defending');

        if (withPlays) {
          // The smallest phone always exercises the real break before calling a play (#717).
          // Closing the tray restores the selected ×4; halftime still requires the normal button.
          if (w === 568 && h === 320) {
            await shutTray();
            await waitMatchState(() => window.__nrlGame.scene.getScene('Match').playback.half >= 2, null,
              'the second half after halftime confirmation', { tray: false });
            if (halfTimeContinuations !== 1) problems.push(`expected one halftime continuation, got ${halfTimeContinuations}`);
          }
          // Call one: the first tile that can be called. Its tag comes once it has been run.
          // A tap inside 300ms of the tiles changing makes no call (#608): tap until the tile lights.
          let called = null;
          let result = '';
          for (let tries = 0; tries < 4 && !result; tries++) {
            await openTray();
            await waitTitle('Your ball');
            // Call at an early play-the-ball. In open play even an early carry can end in an error
            // or a kick before the call reaches the ruck. The same early-tackle limit keeps room
            // for the call to land if the first play-the-ball gives the half no eligible runners.
            const play = await waitMatchState(() => {
              const sc = window.__nrlGame.scene.getScene('Match');
              if (sc.playback.controlPhase !== 'ruck') return null;
              const b = document.querySelector('[data-tray-plays]:not([hidden]) [data-play]:not([disabled])');
              if (!b) return null;
              // The tackle from the open tray's head (" · tackle 2", SuperCOOKED 41: the ball chip steps aside under
              // the tray), else from the chip ("Your ball · tackle 2/5").
              const head = document.querySelector('.nrl-mo-calls:not([hidden]) .nrl-mo-tray-tackle')?.textContent.trim() ?? '';
              const chip = document.querySelector('.nrl-mo-tackle');
              const shown = chip && !chip.hidden && getComputedStyle(chip).display !== 'none';
              if (head) { if (!/tackle [123]$/i.test(head)) return null; }
              else if (shown && !/(^|· )TACKLE [123]\//i.test(chip.textContent.trim())) return null;
              // A try or sin-bin banner intentionally stays over CALLED (#825); wait for it to clear.
              const banner = document.querySelector('.nrl-mo-banner');
              if (banner && !banner.hidden) return null;
              b.click();
              return b.hasAttribute('data-called') ? b.dataset.play : null;
            }, null, 'a callable early-tackle set play');
            called = play;
            // The tap's banner is up in the same turn (#825): CALLED, and the play's name.
            const flash = await page.locator('.nrl-mo-banner').textContent();
            if (!flash?.includes('CALLED') || !flash.includes(SHORT[play])) problems.push(`no called banner after the tap ("${flash ?? ''}")`);
            // The call is in at the tap: COACH is shut for a screen reader at once, the tray itself a moment later (TRAY_CALLED_MS).
            if ((await page.locator('.nrl-mo-bar [data-coach]').getAttribute('aria-expanded')) !== 'false') problems.push('COACH still reads open after the play was called');
            if (!(await page.waitForSelector('.nrl-mo-calls[hidden]', { state: 'attached', timeout: 3000 }).then(() => true, () => false))) problems.push('the tray stayed open after the play was called');
            const badge = await page.locator('.nrl-mo-coach-badge').textContent();
            if (badge !== SHORT[play]) problems.push(`after the call the badge reads "${badge}"`);
            const queued = await page.evaluate(() => { const sc = window.__nrlGame.scene.getScene('Match'); return sc.playback.opts.calls.filter((c) => c.call === 'set-play').map((c) => c.play); });
            if (!queued.includes(play)) problems.push(`the call record has no ${play}`);
            // Its tag, once the play has been run (or lapsed, when the set ended first: try again).
            const text = await waitMatchState((short) => {
              const el = document.querySelector('.nrl-mo-call-result');
              return el && el.textContent.startsWith(short) ? el.textContent : null;
            }, SHORT[play], `${SHORT[play]} result`, { timeoutMs: 60000, tray: false });
            // Measure the tag when its entrance has settled. It passes pointer events through to the pitch.
            const seen = await page.evaluate(async () => {
              const el = document.querySelector('.nrl-mo-call-result');
              if (!el) return 'gone before it settled';
              await Promise.all(el.getAnimations().map((a) => a.finished.catch(() => {})));
              const r = el.getBoundingClientRect();
              const clash = (sel) => {
                const o = document.querySelector(sel);
                if (!o || getComputedStyle(o).display === 'none') return false;
                const q = o.getBoundingClientRect();
                return q.height > 0 && r.left < q.right && q.left < r.right && r.top < q.bottom && q.top < r.bottom;
              };
              return getComputedStyle(el).display === 'none' || !(r.height > 0) ? 'hidden'
                : r.top < 0 || r.bottom > innerHeight ? 'off screen'
                  : clash('.nrl-mo-playback') ? 'over playback' : clash('.nrl-mo-bar [data-coach]') ? 'over COACH' : 'seen';
            });
            await page.screenshot({ path: join(OUT, `result-${w}x${h}.png`) });
            if (seen !== 'seen') problems.push(`the tag "${text}" is ${seen}`);
            if (!/: not run$/.test(text)) result = text;
            else await page.waitForFunction(() => !document.querySelector('.nrl-mo-call-result'), null, { timeout: 5000 }).catch(() => {});
          }
          if (!result) problems.push(`${called} was never run in four tries`);
          else if (!new RegExp(`^${SHORT[called]}( \\+\\d+m|: (no gain|line break!|try!|try against|intercepted|broke down|ball stripped|lost the ball))$`).test(result)) problems.push(`the tag reads "${result}"`);
          else log(`    ${w}x${h}: ${called} called, tag "${result}"`);
        }
        await shutTray();
        if (errors.length) problems.push(`page errors: ${errors.join(' | ')}`);
      } catch (err) {
        problems.push(`threw: ${err.message.split('\n')[0]}`);
        await page.screenshot({ path: join(OUT, `failure-${tag}-${w}x${h}.png`) }).catch(() => {});
      } finally { await ctx.close(); }
      log(`${problems.length ? 'FAIL' : 'ok '} ${name}${problems.length ? ` — ${problems.join('; ')}` : ''}`);
      failed += problems.length ? 1 : 0;
    }
  }
  log(`    match plays (${((Date.now() - started) / 1000).toFixed(1)}s)`);
  return failed;
}
