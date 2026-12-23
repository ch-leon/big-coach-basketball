// CHROMIUM_PATH=/path/to/chromium node scripts/qa-roguelite-card-phones.mjs [cardId ...]
// Optional QA_PHONE_LAYOUT=320-larger selects one label. QA_PHONE_DECK=0,
// 3 or 7 exercises an earlier catalogue in the same game build.
// Real DOM screens and saves, temporary browser profile. Targeted offers
// isolate presentation and input. Draw frequency is measured separately.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const out = 'e2e-output/roguelite-card-phones';
mkdirSync(out, { recursive: true });
const sha = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
const gameChanges = execFileSync('git', ['diff', '--name-only', 'HEAD', '--', 'src', 'tests/helpers'], { encoding: 'utf8' }).trim();
const sizes = [[320, 568, 'normal'], [320, 568, 'larger'], [375, 667, 'normal'], [390, 844, 'larger']];
const requested = new Set(process.argv.slice(2));
const override = process.env.QA_PHONE_DECK === undefined ? null : Number(process.env.QA_PHONE_DECK);

async function setup(override) {
  await import('/src/ui/fonts.ts');
  const { getState, loadState } = await import('/src/core/state.ts');
  const { loadCareer, saveIfChanged, setActiveSlot } = await import('/src/core/save.ts');
  const { acquireSlotWriterSession } = await import('/src/core/storage/writerSession.ts');
  const { ROGUELITE_CARD_PREFIX } = await import('/src/core/storageKeys.ts');
  const { ROGUELITE_SETS } = await import('/src/data/rogueliteSets.ts');
  const { CARDS } = await import('/src/data/cards.ts');
  const { cardFor, deckVersion, LATEST_DECK_VERSION, validDeckVersion } = await import('/src/data/rogueliteDeck.ts');
  const { prepareLeagueCareer } = await import('/src/systems/leagueCareerSetup.ts');
  const { previewLeagueEntry, acceptLeagueEntry } = await import('/src/systems/leagueEntry.ts');
  const { cardOfferView, fillCardOffers, plantCard, playPickCard } = await import('/src/systems/cardWeek.ts');
  const { newStaffMember } = await import('/src/systems/staff.ts');
  const { careerActionClock } = await import('/src/core/season.ts');
  const { drillChangeLine } = await import('/src/systems/partnerDrills.ts');
  const { commitment } = await import('/src/systems/cap.ts');
  const { PLAYS } = await import('/src/match/league/plays.ts');
  const { challengeCover } = await import('/src/systems/individualChallenges.ts');
  const { openRogueliteOpening } = await import('/src/ui/screens/rogueliteOpening.ts');
  const { openCardPick } = await import('/src/ui/cardWeek.ts');
  const { closeModal } = await import('/src/ui/dom.ts');
  const { applyTextSize } = await import('/src/ui/textSize.ts');
  const { fmtMoney } = await import('/src/utils/money.ts');
  const { offeredDecree, preparedLineup, reload } = await import('/tests/helpers/rogueliteSheet.ts');
  const check = (pass, message) => { if (!pass) throw Error(message); };
  check(await acquireSlotWriterSession(1, null) === 'acquired', 'No browser slot lease');
  setActiveSlot(1);
  const version = override ?? LATEST_DECK_VERSION;
  check(validDeckVersion(version), 'Invalid deck version');
  const all = ROGUELITE_SETS.flatMap(set => set.cards);
  const definitions = ROGUELITE_SETS.filter(set => set.version <= version).flatMap(set => set.cards);
  const total = new Set([...CARDS, ...definitions].map(def => def.id)).size;
  const seeds = [574, 7, 30, 60];
  const freshClub = (seed, options) => prepareLeagueCareer({
    clubName: 'Possums', seed, roguelite: true, difficulty: 'normal',
    ...(override == null ? {} : { deckVersionForQA: override }), ...options,
  });
  const bases = new Map();
  async function base(seed, options = {}) {
    const key = JSON.stringify({ seed, ...options });
    if (!bases.has(key)) {
      const fresh = await freshClub(seed, options);
      if (fresh.roguelite) fresh.roguelite.opening.confirmed = true;
      const preview = previewLeagueEntry(fresh, fresh.competitions.world.profile.startingDivisionId);
      if (!preview.ok) throw Error(preview.message);
      const entry = acceptLeagueEntry(fresh, preview.preview);
      if (!entry.ok) throw Error(entry.message);
      bases.set(key, entry.state);
    }
    return structuredClone(bases.get(key));
  }
  const side = await base(874);
  // Make all age and skill prerequisites available in the requested catalogue.
  for (const player of side.squad) {
    const spot = side.lineup.starters.indexOf(player.id);
    player.age = spot >= 0 && spot < 3 ? 21 : spot === 3 ? 30 : 22;
    const trait = { 0: 'lastLine', 4: 'bigBoot', 5: 'playmaker' }[spot];
    if (trait) player.traits = [{ id: trait, level: 1 }];
  }
  const cases = new Map();
  async function make(def) {
    if (def.kind === 'decree') return offeredDecree(side, def.id).state;
    const turns = def.kind === 'preparation' ? [874] : def.id === 'mentorSession' ? [575] : seeds;
    for (const seed of turns) {
      const state = def.kind === 'preparation' ? preparedLineup(await base(seed, { startingClub: 'academy' }))
        : def.id === 'localTradies' ? priorChoice(await base(seed), 'workingBee') : await base(seed);
      if (def.id === 'coachingClinic') state.staff.push(newStaffMember(state, { attackCoach: 'direct' }, 'Pat'));
      if (def.id === 'razzleAttackCoach') state.reputation = PLAYS.razzleRep;
      if (def.id === 'chaseInPairs') {
        const s = state.lineup.starters;
        [s[1], s[2], s[6], s[8]] = [s[6], s[8], s[1], s[2]];
      }
      state.cardWeek.owed = 1;
      state.cardWeek.grants++;
      const ordinary = fillCardOffers(state);
      const result = plantCard(ordinary, def.id);
      if (typeof result === 'string') continue;
      // Spread targeted faces across all five positions, including below the fold.
      const cards = result.cardWeek.offers[0].cards;
      const index = definitions.indexOf(def) % cards.length;
      const first = cards.shift();
      cards.splice(index, 0, first);
      const face = cardOfferView(result).cards.find(c => c.cardId === def.id);
      if (face && !face.refusal) return result;
    }
    throw Error('No eligible fixture for ' + def.id);
  }
  function priorChoice(state, id) {
    const prior = plantCard(state, id);
    check(typeof prior !== 'string', 'Missing prior choice ' + id);
    const played = playPickCard(prior, 0, cardOfferView(prior).cards[0].expenses?.[0]?.key);
    check(typeof played !== 'string', 'Could not play ' + id);
    return played.state;
  }
  function block(state, def) {
    if (def.kind === 'player') state.money = 0;
    if (def.kind === 'clubExpense') {
      if (def.id === 'oldBoysDay' || def.id === 'farewellFund') {
        for (const p of state.squad) p.age = Math.min(29, p.age);
      } else if (def.id === 'coachingClinic') state.staff = state.staff.filter(m => m.role !== 'attackCoach');
      else state.money = 0;
    }
    if (def.kind === 'sponsor') state.cardWeek.sponsorDeal = priorChoice(state, 'winningRun').cardWeek.sponsorDeal;
    if (def.kind === 'preparation') {
      if (def.id === 'pinThemBack') delete state.lineup.kicker;
      else if (def.id === 'shortSideSession') state.lineup.plays = [];
      else if (def.id === 'slideTogether') state.lineup.tactics.defence = 'compressed';
      else state.cardWeek.preparation = priorChoice(state, def.id === 'safeHands' ? 'chaseSquad' : 'safeHands').cardWeek.preparation;
    }
    if (def.id === 'razzleAttackCoach') state.reputation = 0;
    else if (def.kind === 'staff') state.staff.push(newStaffMember(state, { attackCoach: 'direct' }, 'Existing Coach'));
    if (def.kind === 'partnerDrill') {
      for (const p of state.squad) p.injuredWeeks = 2;
    }
    if (def.kind === 'trait') {
      for (const p of state.squad) p.traits = [{ id: def.trait, level: 3 }];
    }
    if (def.kind === 'decree') {
      const unavailable = def.id === 'oneLastDance' ? state.squad.filter(p => p.age >= 30)
        : ['superSub', 'freshLegs'].includes(def.id) ? state.squad.filter(p => !state.lineup.starters.includes(p.id))
        : state.squad;
      for (const p of unavailable) p.injuredWeeks = 2;
    }
  }
  const install = state => {
    closeModal();
    loadState(state);
    check(saveIfChanged(state, true), 'Could not save test offer');
  };
  const open = state => {
    install(state);
    check(openCardPick(), 'No card picker');
  };
  let current;
  window.present = async ({ id, size, blocked }) => {
    const def = definitions.find(c => c.id === id);
    if (!cases.has(id)) cases.set(id, reload(await make(def)));
    const state = structuredClone(cases.get(id));
    if (blocked) block(state, def);
    state.settings.textSize = size;
    applyTextSize(size);
    open(state);
    await document.fonts.ready;
    const view = cardOfferView(getState());
    const face = view.cards.find(c => c.cardId === id);
    check(face && view.cards.length === (def.kind === 'decree' ? 3 : 5), 'Missing or short offer');
    const action = def.kind === 'decree' ? '[data-card-choice]' : '[data-card-play-now]';
    const reason = def.kind === 'decree' ? face.takeRefusal : face.refusal;
    check(!!reason === blocked, 'Unexpected availability ' + reason);
    if (blocked && id === 'oneLastDance') check(reason.includes('30'), 'Explain that a veteran is required');
    if (blocked && id === 'superSub') check(reason.includes('bench'), 'Explain that a bench player is required');
    current = { face, def, action, blocked, reason, before: getState() };
    return { action, reason, review: !!(face.targets || face.drillPairs || face.expenses || face.preparation || face.kind === 'player') };
  };
  function inspectLayout(screen, pane, head, bar) {
    check(pane.clientHeight >= 44, 'No vertical scrolling space');
    for (const el of [screen, pane, head, bar]) {
      check(el.scrollWidth <= el.clientWidth + 1, 'Horizontal overflow ' + el.className);
    }
    for (const button of [...head.querySelectorAll('button'), ...bar.querySelectorAll('button')]) {
      const box = button.getBoundingClientRect();
      if (!box.width && !box.height) continue;
      check(box.width >= 44 && box.height >= 44 && box.left >= 0 && box.right <= innerWidth + 1
        && box.top >= 0 && box.bottom <= innerHeight + 1, 'Clipped or small control ' + button.textContent);
    }
    for (const el of screen.querySelectorAll('[data-card-id], [data-card-target], [data-drill-player], [data-expense-target]')) {
      const box = el.getBoundingClientRect();
      check(box.width >= 44 && box.height >= 44, 'Small touch target ' + el.textContent.slice(0, 35));
      check(el.scrollWidth <= el.clientWidth + 1, 'Clipped choice ' + el.textContent.slice(0, 35));
    }
    for (const el of screen.querySelectorAll('.nrl-cardpart-inner')) {
      check(el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= el.clientHeight + 1, 'Clipped face ' + el.textContent.slice(0, 35));
    }
  }
  window.inspect = phase => {
    const { face, action, blocked, reason, before } = current;
    const review = phase !== 'pick';
    const screen = document.querySelector(review ? '.nrl-card-play-review' : '[data-card-pick]');
    check(screen, 'Missing ' + phase);
    inspectLayout(screen, screen.querySelector('.nrl-pick-scroll'), screen.querySelector('.nrl-card-head'), screen.querySelector('.nrl-pick-bar'));
    if (!review) {
      const card = screen.querySelector('[data-selected]');
      check(card?.dataset.cardId === face.cardId, 'Selection failed');
      const text = card.textContent;
      check(text.includes(face.player?.name ?? face.title), 'Missing title');
      if (face.specialist) {
        for (const s of [face.specialist.strengths, face.specialist.weakness, face.specialist.role]) check(text.includes(s), 'Missing profile ' + s);
      }
      if (face.staff) {
        check(text.includes(face.staff.blurb), 'Missing coach requirements');
        check(text.includes(fmtMoney(face.staff.wage)), 'Missing coach wage');
        if (face.staff.feeSaved) check(text.includes(fmtMoney(face.staff.feeSaved)), 'Missing waived fee');
        for (const play of face.staff.plays ?? []) check(text.includes(play), 'Missing taught play ' + play);
      }
      if (face.trait) check(text.includes(face.trait.blurb), 'Missing trait benefit');
      if (face.kind === 'sponsor') check(/W\d+ · (Away|Home|Neutral) v /.test(face.detail), 'Missing sponsor fixture');
      if (face.kind !== 'player') check(text.includes(face.effect), 'Missing effect ' + face.effect);
      if (face.detail) check(text.includes(face.detail), 'Missing detail ' + face.detail);
      check(screen.querySelector(action)?.disabled === blocked, 'Wrong action availability');
      if (blocked) {
        check(screen.querySelector('.nrl-pick-bar').textContent.includes(reason), 'Missing refusal ' + reason);
        check(getState() === before, 'Refusal changed the save');
      }
    } else if (face.preparation) {
      const terms = screen.querySelector('[data-card-preparation] dl')?.textContent;
      check(terms?.includes(face.preparation.match), 'Missing preparation fixture');
      for (const row of face.preparation.rows) {
        check(terms.includes(row.name) && terms.includes(row.label), 'Missing match changes for ' + row.name);
      }
    } else if (face.player) {
      const quote = screen.querySelector('[data-card-signing] dl')?.textContent;
      for (const value of [face.price, face.player.salary, before.money, before.money - face.price])
        check(quote?.includes(fmtMoney(value)), 'Missing fee, cash or salary ' + value);
      const meter = screen.querySelector('[role="meter"]');
      check(meter, 'Missing cap preview');
      current.capAfter = Number(meter.getAttribute('aria-valuenow'));
      meter.scrollIntoView({ block: 'center' });
      const box = meter.getBoundingClientRect();
      const pane = screen.querySelector('.nrl-pick-scroll').getBoundingClientRect();
      check(box.top >= pane.top && box.bottom <= pane.bottom, 'Cap meter unreachable');
    }
    if (review) check(screen.querySelector('[data-card-confirm]').disabled === (phase === 'target'), 'Review availability');
    if (phase === 'review' && face.expenses) {
      const row = screen.querySelector('[data-expense-target][aria-pressed=true]');
      const quote = face.expenses.find(option => option.targetId === row?.dataset.expenseTarget);
      check(quote, 'No eligible expense selected');
      const { label, detail, normal, otherDiscount, saving, limit, due, status } = quote;
      const payment = status === 'pending' ? ['No charge today'] : [due, before.money, before.money - due].map(fmtMoney);
      for (const field of [label, detail, ...[normal, otherDiscount, saving, limit].map(fmtMoney), ...payment]) {
        check(row.textContent.includes(field), 'Missing expense term ' + field);
      }
      current.quote = quote;
    }
    if (phase === 'review' && face.drillPairs) {
      const players = [...screen.querySelectorAll('[data-drill-player][aria-pressed=true]')];
      check(players.length === 2, 'Expected two selected partners');
      const ids = players.map(p => p.dataset.drillPlayer);
      const pair = face.drillPairs.find(p => p.players.every(member => ids.includes(member.playerId)));
      check(pair, 'Invalid partner combination');
      for (const member of pair.players) {
        const chosen = players[ids.indexOf(member.playerId)].textContent;
        check(chosen.includes(member.name) && chosen.includes(member.role), 'Missing partner detail');
        for (const change of member.changes) check(chosen.includes(drillChangeLine(change)), 'Missing stat or fatigue change');
      }
      current.pair = pair;
    }
    if (phase === 'review' && (face.trait || face.kind === 'decree')) {
      const tile = screen.querySelector('[data-card-target][aria-pressed=true]');
      const target = face.targets.find(t => t.playerId === tile?.dataset.cardTarget);
      check(target && screen.querySelector('[data-card-confirm]').textContent.includes(target.name), 'Wrong named target');
      current.target = target;
    }
  };
  window.afterPlay = () => {
    const { face, def, before, capAfter, target, pair, quote } = current;
    const saved = loadCareer();
    check(saved.status === 'ok' && !saved.repairs.length, 'Could not reopen the played card');
    for (const state of [getState(), saved.state]) {
      if (face.preparation) {
        const pending = state.cardWeek.preparation;
        const players = face.preparation.rows.map(r => r.playerId);
        check(pending?.cardId === face.cardId && pending.playerIds.join() === players.join(), 'Wrong staged preparation');
        check(state.cardWeek.history.at(-1)?.action === 'take' && state.cardWeek.history.at(-1).cardId === def.id,
          'Expected a take only until kickoff');
      } else check(state.cardWeek.history.at(-1)?.cardId === face.cardId, 'Play not committed ' + face.title);
      if (face.player) {
        check(state.squad.some(p => p.name === face.player.name && p.deal?.salary === face.player.salary), 'Signed wage changed');
        check(state.money === before.money - face.price, 'Cash differs from quote');
        check(commitment(state.squad, careerActionClock(state).season) === capAfter, 'Cap differs from preview');
      }
      if (face.staff) check(state.staff.some(p => p.wage === face.staff.wage && p.speciality === def.role.attackCoach), 'Coach wage changed');
      if (face.trait) check(state.squad.find(p => p.id === target.playerId)?.traits.some(
        t => t.id === def.trait && t.level === target.level), 'Wrong trait recipient or level');
      if (face.kind === 'decree') check(state.cardWeek.decree?.id === def.id &&
        state.cardWeek.decree.playerId === target?.playerId, 'Adoption or nominee missing');
      if (quote) {
        const receipt = state.cardWeek.history.at(-1).expense;
        check(before.money - state.money === quote.due, 'Unexpected charge');
        for (const key of ['targetId', 'normal', 'otherDiscount', 'saving', 'limit', 'due', 'status']) {
          check(receipt?.[key] === quote[key], 'Receipt differs from quote · ' + key);
        }
        if (def.id === 'juniorScholarship') {
          const recruit = state.squad.find(p => p.id === quote.targetId);
          check(recruit?.deal?.salary === quote.normal, 'Scholarship changed full cap wage');
        }
      }
      if (pair) {
        for (const person of pair.players) for (const change of person.changes) {
          const value = change.stat === 'fatigue' ? state.cardWeek.weeklyFatigue[person.playerId]
            : state.squad.find(p => p.id === person.playerId).stats[change.stat];
          check(value === change.after, 'Drill differs from preview');
        }
      }
      if (face.kind === 'sponsor') {
        const deal = state.cardWeek.sponsorDeal;
        check(deal?.cardId === def.id && face.effect.includes(fmtMoney(deal.payout)), 'Sponsor terms changed');
        check(deal.window?.fixtureIds.length === face.detail.match(/W\d+ · /g).length, 'Sponsor window changed');
      }
    }
    closeModal();
  };
  window.noUnlocks = () => check(!Object.keys(localStorage).some(key => key.startsWith(ROGUELITE_CARD_PREFIX)),
    'Unexpected profile unlock');
  window.controls = async size => {
    applyTextSize(size);
    check(Math.abs(parseFloat(getComputedStyle(document.documentElement).fontSize) -
      (size === 'normal' ? 16 : 20.8)) < 0.01, 'Text scale not applied');
    const silver = ['hookerSigning', 'propSigning', 'blueprint:coachsOffice', 'cashInjection', 'training:stamina',
      'assistantCoach', 'rare-signing:fullback', 'analyst'];
    for (const options of [{ startingClub: 'local' }, { startingClub: 'academy' }, { mickPreset: 'thin' },
      { mickPreset: 'ready' }, { pinnedPlaytest: true }, { roguelite: false, cardWeek: true }]) {
      if (options.startingClub || options.mickPreset) {
        const fresh = await freshClub(574, options);
        if (options.startingClub) {
          check(deckVersion(fresh) === version, 'Wrong fresh deck');
          check(all.every(def => !!cardFor(fresh, def.id) === definitions.includes(def)), 'Wrong versioned cards');
        }
        fresh.settings.textSize = size;
        install(fresh);
        const screen = openRogueliteOpening(() => document.createElement('div'));
        check(!screen.querySelector('[data-opening-pack-card]'), 'Pack revealed early');
        Array.from(screen.querySelectorAll('button')).find(b => b.textContent === 'Skip').click();
        inspectLayout(screen, screen.querySelector('.nrl-opening-scroll'), screen.querySelector('.nrl-opening-head'), screen.querySelector('.nrl-opening-footer'));
        const pack = [...screen.querySelectorAll('[data-opening-pack-card]')].map(el => el.dataset.openingPackCard);
        const expected = options.mickPreset ? silver : fresh.roguelite.opening.pack.map(c => c.cardId);
        check(pack.length === 8 && pack.join() === expected.join(), 'Wrong pack ' + pack.join());
        closeModal();
        if (options.startingClub) continue;
      }
      const state = await base(574, options);
      if (options.mickPreset) {
        const branch = state.roguelite.mick;
        const projection = challengeCover(state, 'showground', branch.participantId);
        const [position, name] = options.mickPreset === 'thin' ? ['prop', 'Reg Tie-Up'] : ['halfback', 'Clancy Tacklebox'];
        check(!projection.reason && projection.role === 'starter' && projection.cover?.position === position &&
          projection.cover.name === name, 'Derby cover changed to ' + projection.cover?.name);
      }
      check(!deckVersion(state) && all.every(def => !cardFor(state, def.id) && typeof plantCard(state, def.id) === 'string'), 'Expansion leaked');
      if (!options.roguelite && options.cardWeek) {
        state.settings.textSize = size;
        open(fillCardOffers(state));
        const pick = document.querySelector('[data-card-pick]');
        inspectLayout(pick, pick.querySelector('.nrl-pick-scroll'), pick.querySelector('.nrl-card-head'), pick.querySelector('.nrl-pick-bar'));
        const cards = [...document.querySelectorAll('[data-card-id]')];
        check(cards.length === 5 && cards.every(c => !all.some(def => def.id === c.dataset.cardId)), 'Unexpected regular face');
        closeModal();
      }
    }
  };
  return { version, total, cards: definitions.map(({ id, kind }) => ({ id, kind })) };
}

const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false,
  fs: { allow: [process.cwd(), realpathSync('node_modules/@fontsource')] } }, cacheDir: out + '/cache' });
await server.listen();
let browser;
try {
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? '/opt/pw-browsers/chromium' });
  const page = await browser.newPage({ hasTouch: true, isMobile: true, reducedMotion: 'reduce' });
  page.setDefaultTimeout(4500);
  const errors = [];
  const rows = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('response', r => { if (r.status() >= 400) errors.push(r.url()); });
  const url = server.resolvedUrls.local[0] + 'qa';
  const body = readFileSync('index.html', 'utf8').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '');
  await page.route(url, route => route.fulfill({ body, contentType: 'text/html' }));
  await page.goto(url, { timeout: 30000 });
  const { version, cards, total } = await page.evaluate(setup, override);
  assert.equal(total, 55 + cards.length);
  const sizesByVersion = { 0: 55, 3: 70, 7: 90, 12: 120 };
  if (version in sizesByVersion) assert.equal(total, sizesByVersion[version]);
  const selected = cards.filter(c => !requested.size || requested.has(c.id));
  assert.equal(selected.length, requested.size || cards.length);
  assert.equal(new Set(selected.map(c => c.id)).size, selected.length);
  console.log('Testing', sha, 'version', version, selected.length, 'cards');
  const layouts = [];
  const samples = new Set();
  const tap = selector => page.locator(selector).first().tap();
  for (const [width, height, size] of sizes) {
    const label = width + '-' + size;
    if (process.env.QA_PHONE_LAYOUT && process.env.QA_PHONE_LAYOUT !== label) continue;
    layouts.push(label);
    await page.setViewportSize({ width, height });
    await page.evaluate(size => window.controls(size), size);
    for (const { id, kind } of selected) {
      for (const blocked of [false, true]) {
        const row = { label, id, kind, blocked };
        try {
          const { action, review, reason } = await page.evaluate(opts => window.present(opts), { id, size, blocked });
          if (reason) row.reason = reason;
          const card = page.locator('[data-card-id="' + id + '"]');
          if (blocked) {
            // An aria-disabled face still lets the coach inspect the reason.
            // Hit the visible portion with a real touchscreen input.
            const [x, y] = await card.evaluate(el => {
              el.scrollIntoView({ block: 'center' });
              const rect = el.getBoundingClientRect();
              const pane = el.closest('.nrl-pick-scroll').getBoundingClientRect();
              const x = rect.x + rect.width / 2;
              const y = (Math.max(rect.top, pane.top) + Math.min(rect.bottom, pane.bottom)) / 2;
              if (!el.contains(document.elementFromPoint(x, y))) throw Error('Cannot reach blocked face');
              return [x, y];
            });
            await page.touchscreen.tap(x, y);
          } else await card.tap();
          await page.evaluate(() => window.inspect('pick'));
          if (!blocked) {
            if (review) {
              await tap(action);
              if (kind !== 'player' && kind !== 'preparation') {
                await page.evaluate(() => window.inspect('target'));
                if (kind === 'partnerDrill') {
                  await tap('[data-drill-player]');
                  await page.evaluate(() => window.inspect('target'));
                  await tap('[data-drill-player][aria-pressed=false]');
                } else await tap(kind === 'clubExpense' ? '[data-expense-target]' : '[data-card-target]');
              }
              await page.evaluate(() => window.inspect('review'));
            }
            const sample = label + '-' + kind;
            if (!samples.has(sample)) {
              await page.locator('.nrl-card-motion-layer').first().waitFor({ state: 'hidden' });
              await page.screenshot({ path: out + '/' + sample + '.png' });
              samples.add(sample);
            }
            await tap(review ? '[data-card-confirm]' : action);
            await page.evaluate(() => window.afterPlay());
          }
        } catch (error) {
          row.error = error.message.split('\n')[0];
          console.error(label, id, blocked, row.error);
          await page.screenshot({ path: out + '/failed-' + label + '-' + id.replaceAll(':', '-') + '-' + blocked + '.png' });
        }
        rows.push(row);
      }
    }
    await page.evaluate(() => window.noUnlocks());
    console.log(label, 'controls passed, card checks', rows.filter(r => r.label === label && !r.error).length, '/', 2 * selected.length);
  }
  const report = { sha, gameChanges, browser: browser.version(), version, total, layouts, errors, rows };
  writeFileSync(out + '/results-v' + version + '.json', JSON.stringify(report, null, 2));
  assert.ok(layouts.length, 'No matching phone size');
  assert.equal(rows.length, layouts.length * selected.length * 2);
  assert.deepEqual(errors, []);
  assert.equal(rows.filter(r => r.error).length, 0);
} finally {
  await browser?.close();
  await server.close();
}
