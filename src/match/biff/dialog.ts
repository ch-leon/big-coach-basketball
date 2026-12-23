import { AudioEngine, type SfxName } from '../../fx/audio';
import { drawBust } from '../../labs/art/chibi/portrait';
import { makeRng } from '../../utils/rng';
import { haptic } from '../../ui/haptics';
import { ROTATE_ON_CLASS, showLandscapeDialog } from '../../ui/orientation';
import { hashString } from '../../art/match/kit';
import { BIFF_GUIDE_KEY } from '../../core/storageKeys';
import type { ScuffleWinner } from '../league/scuffle';
import { attack, blocking, chargeTime, step, type Move } from './fight';
import { buzzFor } from './buzz';
import { bout, spark, type Fixture } from './fixture';
import { pitch } from './pitch';
import styles from './dialog.css?inline';

interface Options extends Fixture {
  save: (winner: ScuffleWinner) => boolean;
  resume: () => void;
  sound?: (kind:SfxName) => void;
}
export interface BiffHandle { close: () => void }
type Mode = 'intro' | 'ready' | 'fight' | 'ending' | 'result';
interface Touch { id:number; x:number; y:number; tugged:boolean }

function guideSeen() {
  try { return localStorage.getItem(BIFF_GUIDE_KEY) === '1'; }
  catch { return false; }
}
function rememberGuide() {
  try { localStorage.setItem(BIFF_GUIDE_KEY, '1'); }
  catch { /* The controls show again next time. */ }
}

/** Write text only when it changes: the HUD runs every frame, and a rewrite can make a screen reader repeat the call. */
function setText(node:Element, text:string) {
  if (node.textContent !== text) node.textContent = text;
}

export function showBiff(opts: Options): BiffHandle {
  const {prompt} = opts;
  const {fight, kits, winner, result} = bout(opts);
  const random = makeRng(prompt.tick ^ hashString(prompt.home.key + '/' + prompt.away.key)).next;
  const ring = document.createElement('dialog');
  ring.className = 'biff';
  ring.setAttribute('aria-label', 'BIFF! Match paused');
  ring.innerHTML = `
    <canvas class="ground" aria-hidden="true"></canvas>
    <section class="intro">
      <h1>BIFF<span>!</span></h1>
      <button class="help" data-biff-help aria-label="How to fight">?</button>
      <p class="stakes"><b></b><span>Win it and your side lifts. Both get binned.</span></p>
      <article class="pick player"><span class="tag">You</span><canvas></canvas><b></b><small></small></article>
      <article class="pick rival"><span class="tag">Rival</span><canvas></canvas><b></b><small></small></article>
      <footer><button data-hb-skip>Skip</button><button class="primary" data-hb-start>Square up ▸</button></footer>
    </section>
    <section class="match">
      <div class="hud">
        <div class="meter player"><div class="caption"><b></b><span>You</span></div>
          <div class="balance"><i></i></div><div class="legs"><i></i></div></div>
        <button class="clock" aria-label="Pause fight">10</button>
        <div class="meter rival"><div class="caption"><b></b><span>Rival</span></div>
          <div class="balance"><i></i></div><div class="legs"><i></i></div></div>
      </div>
      <div class="feedback" aria-live="polite"></div>
      <div class="pad"><div class="stick" role="application" aria-label="Drag sideways to lean, swipe down to tug"><span>◀　▶</span><i></i></div><b>↓ Tug</b></div>
      <div class="actions"><button class="block" data-biff-block>Block</button><button class="punch" data-biff-punch>Punch<small>Hold heavy</small></button></div>
      <span class="hint"></span>
    </section>
    <section class="result">
      <h2 class="verdict"></h2><div class="outcome" role="status"></div>
      <footer><button class="primary" data-hb-continue>Back to footy ▸</button></footer>
    </section>
    <section class="guide" aria-labelledby="biff-guide" hidden>
      <h2 id="biff-guide"></h2>
      <p>Watch for the call above your rival’s head. That’s your cue.</p>
      <ul>
        <li><b>Block <kbd>K</kbd></b> Hold it just before it lands. On “Open!” punch back.</li>
        <li><b>Lean back <kbd>A</kbd></b> Drag left to dodge a swing. On “Open!” punch back.</li>
        <li><b>Punch <kbd>J</kbd></b> Tap to jab. Hold and let go for a heavy.</li>
        <li><b>Tug <kbd>S</kbd></b> Swipe down to drag them out of a block.</li>
      </ul>
      <p>Mashing drains the yellow bar. Rest to refill it. Be in front after ten seconds, or put them on the deck.</p>
      <button class="primary" data-biff-guide></button>
    </section>`;
  const css = document.createElement('style');
  css.textContent = styles;
  ring.append(css);
  const get = (name:string) => ring.querySelector<HTMLElement>('.' + name)!;
  const start = ring.querySelector<HTMLButtonElement>('[data-hb-start]')!;
  const skip = ring.querySelector<HTMLButtonElement>('[data-hb-skip]')!;
  const back = ring.querySelector<HTMLButtonElement>('[data-hb-continue]')!;
  const help = ring.querySelector<HTMLButtonElement>('[data-biff-help]')!;
  const guide = get('guide');
  const guideDone = ring.querySelector<HTMLButtonElement>('[data-biff-guide]')!;
  get('stakes b').textContent = spark(prompt, opts.side);
  const meters = ['player','rival'].map((id,i) => {
    const p = i ? fight.cpu : fight.you;
    const card = get('pick.' + id);
    const meter = get('meter.' + id);
    card.querySelector('b')!.textContent = meter.querySelector('b')!.textContent = p.profile.name;
    card.querySelector('small')!.textContent = {lean:'Quick hands', stocky:'Big hitter', athletic:'All-rounder'}[p.profile.build];
    const face = drawBust(p.profile, kits[i], i ? 'closed' : 'smirk');
    const canvas = card.querySelector('canvas')!;
    canvas.width = face.w;
    canvas.height = face.h;
    const ctx = canvas.getContext('2d')!;
    const data = ctx.createImageData(face.w, face.h);
    data.data.set(face.data);
    ctx.putImageData(data,0,0);
    return {balance:meter.querySelector('i')!, legs:meter.querySelector<HTMLElement>('.legs i')!};
  });
  document.body.append(ring);
  ring.oncancel = e => {
    e.preventDefault();
    if (mode === 'intro') { if (!guide.hidden) closeGuide(guideOpener); }
    else pause(!paused);
  };
  // Chromium closes a dialog on a second Escape whatever oncancel says. Without this the match would wait for good.
  ring.onclose = () => {
    if (!closed && !document.documentElement.classList.contains(ROTATE_ON_CLASS)) ring.showModal();
  };
  ring.oncontextmenu = e => e.preventDefault();
  let mode:Mode = 'intro';
  let paused = false, closed = false;
  let elapsed = 0, ending = 0, freeze = 0;
  let message = '', messageTime = 0;
  let chargingSince:number|null = null;
  let queuedFollowUp:Move|null = null;
  let frame = 0;
  let localAudio:AudioEngine|undefined;
  function unlock() {
    if (opts.sound || localAudio) return;
    try {
      localAudio = new AudioEngine(undefined, {muted:false,volume:.45});
      void localAudio.resume();
    } catch { /* The lab can run without audio. */ }
  }
  function sound(kind:SfxName) {
    if (opts.sound) opts.sound(kind);
    else localAudio?.playSfx(kind);
  }
  function setMode(value:Mode) {
    mode = value;
    ring.dataset.mode = value;
  }
  function close() {
    if (closed) return;
    closed = true;
    cancelAnimationFrame(frame);
    window.removeEventListener('blur', autoPause);
    document.removeEventListener('visibilitychange', visibility);
    localAudio?.dispose();
    view.close();
    closeDialog();
    ring.remove();
  }
  function notice(text:string, seconds = .36) {
    message = text;
    messageTime = seconds;
  }
  // The guide's button opens where Square up was, so a double tap would go straight through it.
  let guideMoved = -Infinity;
  let guideOpener:HTMLElement = start;
  const settled = () => performance.now() - guideMoved > 350;
  function openGuide(title:string, label:string, done:() => void) {
    guideMoved = performance.now();
    guide.querySelector('h2')!.textContent = title;
    guideDone.textContent = label;
    guideDone.onclick = () => { if (settled()) done(); };
    guide.hidden = false;
    get('intro').inert = get('match').inert = true;
    guide.scrollTop = 0;
    guideDone.focus({preventScroll:true});
  }
  function closeGuide(focus:HTMLElement) {
    guideMoved = performance.now();
    guide.hidden = true;
    get('intro').inert = get('match').inert = false;
    focus.focus();
  }
  function pause(value:boolean) {
    if (!ring.open || (mode !== 'fight' && mode !== 'ready')) return;
    paused = value;
    resetInput();
    if (value) openGuide('Time off', 'Resume', () => pause(false));
    else closeGuide(get('clock'));
  }
  function autoPause() { pause(true); }
  function visibility() { if (document.hidden) autoPause(); }
  window.addEventListener('blur', autoPause);
  document.addEventListener('visibilitychange', visibility);
  get('clock').onclick = () => pause(true);
  function begin() {
    if (mode !== 'intro' || !ring.open) return;
    unlock();
    elapsed = 0;
    setMode('ready');
    renderHUD();
    closeGuide(get('clock'));
  }
  help.onclick = () => {
    if (mode !== 'intro' || !ring.open || !settled()) return;
    guideOpener = help;
    openGuide('How to fight', 'Got it', () => { rememberGuide(); closeGuide(help); });
  };
  // BIFF is rare, so a coach's first one stops on the controls before the clock runs.
  start.onclick = () => {
    if (mode !== 'intro' || !ring.open || !settled()) return;
    guideOpener = start;
    if (guideSeen()) begin();
    else openGuide('How to fight', 'Square up ▸', () => { rememberGuide(); begin(); });
  };
  skip.onclick = () => {
    if (mode !== 'intro' || !ring.open || !settled()) return;
    unlock();
    fight.result = result(prompt.automatic);
    finish(prompt.automatic);
  };
  function finish(team:ScuffleWinner) {
    if (closed || mode === 'ending' || mode === 'result') return;
    resetInput();
    setMode('ending');
    sound('whistle');
    get('verdict').textContent = {win:'You win!', loss:'You lose!', draw:'Draw!'}[fight.result!];
    const save = () => {
      if (closed) return;
      if (!opts.save(team)) {
        get('outcome').textContent = 'Couldn’t save the result. Check storage and try again.';
        back.textContent = 'Retry save';
        back.onclick = save;
        return;
      }
      const lift = team === 'draw' ? 'No lift' : opts[team].name + ' fired up';
      const penalty = prompt.offender === 'home' ? opts.away.name : opts.home.name;
      get('outcome').textContent = lift + ' · Both binned · Penalty to ' + penalty;
      back.textContent = 'Back to footy ▸';
      back.onclick = () => {
        if (closed) return;
        close();
        opts.resume();
      };
    };
    save();
  }
  const live = () => mode === 'fight' && !paused && !closed && ring.open;
  const pointers = new Map<string,Touch>();
  const keys = new Set<string>();
  function resetInput() {
    queuedFollowUp = null;
    for (const [id, pointer] of pointers) {
      const target = get(id);
      if (target.hasPointerCapture(pointer.id)) target.releasePointerCapture(pointer.id);
    }
    pointers.clear();
    keys.clear();
    chargingSince = null;
    fight.you.charging = fight.you.guard = false;
    fight.you.move = 0;
    get('stick').querySelector('i')!.style.transform = '';
    get('block').classList.remove('active');
    get('punch').classList.remove('charged');
  }

  function beginCharge() {
    if (chargingSince !== null) return;
    chargingSince = performance.now();
    fight.you.charging = true;
    fight.you.chargeAge = 0;
  }

  function attempt(kind:Move) {
    const { action, counter } = fight.you;
    if (action?.landed && (kind === 'tug' || counter) && action.end - action.age < .24) {
      queuedFollowUp = kind;
      return;
    }
    if (attack(fight.you, kind)) {
      sound('whoosh');
      if (fight.you.action?.counter) notice('Counter!', .28);
    } else if (fight.you.stamina < (kind === 'heavy' ? 31 : 18)) notice('Catch breath', .3);
  }

  function releasePunch(cancel:boolean) {
    if (chargingSince === null) return;
    const heavy = performance.now() - chargingSince >= chargeTime * 1000;
    chargingSince = null;
    fight.you.charging = false;
    get('punch').classList.remove('charged');
    if (live() && !cancel) attempt(heavy ? 'heavy' : 'jab');
  }

  function block(value:boolean) {
    fight.you.guard = value;
    get('block').classList.toggle('active', value);
  }

  const knob = get('stick').querySelector('i')!;
  function drag(e:PointerEvent, point:Touch) {
    const radius = get('stick').clientWidth * .33;
    const dx = e.clientX - point.x, dy = e.clientY - point.y;
    const ratio = Math.max(1, Math.hypot(dx, dy) / radius);
    knob.style.transform = 'translate(' + dx / ratio + 'px,' + dy / ratio + 'px)';
    if (!point.tugged && dy > radius * .81 && dy > Math.abs(dx)) {
      point.tugged = true;
      attempt('tug');
    }
    fight.you.move = Math.max(-1, Math.min(1, dx / radius));
  }

  for (const id of ['pad', 'punch', 'block']) {
    const button = get(id);
    button.addEventListener('pointerdown', e => {
      e.preventDefault();
      if (!live() || pointers.has(id)) return;
      button.setPointerCapture(e.pointerId);
      const point = { id: e.pointerId, x: e.clientX, y: e.clientY, tugged: false };
      pointers.set(id, point);
      if (id === 'punch') beginCharge();
      if (id === 'block') block(true);
      if (id === 'pad') {
        const bounds = get('stick').getBoundingClientRect();
        point.x = bounds.x + bounds.width / 2;
        drag(e, point);
      }
    });
    button.addEventListener('pointermove', e => {
      const point = pointers.get(id);
      if (point?.id === e.pointerId && id === 'pad') drag(e, point);
    });
    function release(e:PointerEvent) {
      if (pointers.get(id)?.id !== e.pointerId) return;
      pointers.delete(id);
      if (id === 'punch') releasePunch(e.type !== 'pointerup');
      if (id === 'block') block(false);
      if (id === 'pad') {
        fight.you.move = 0;
        knob.style.transform = '';
      }
    }
    for (const event of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) button.addEventListener(event, release);
  }

  ring.addEventListener('keydown', e => {
    e.stopPropagation();
    if (e.repeat) {
      // A held Enter must not press each button as it appears.
      if (e.key === 'Enter') e.preventDefault();
      return;
    }
    const key = e.key.toLowerCase();
    if (!live()) return;
    keys.add(key);
    if (key === 'a' || key === 'arrowleft') fight.you.move = -1;
    if (key === 'd' || key === 'arrowright') fight.you.move = 1;
    if (key === 's' || key === 'arrowdown') attempt('tug');
    if (key === 'j') beginCharge();
    if (key === 'k') block(true);
  });
  ring.addEventListener('keyup', e => {
    const key = e.key.toLowerCase();
    e.stopPropagation();
    if (!keys.delete(key)) return;
    if (key === 'j') releasePunch(false);
    if (key === 'k') block(false);
    if (['a', 'd', 'arrowleft', 'arrowright'].includes(key)) fight.you.move = 0;
  });
  function renderHUD() {
    for (const [index, p] of [fight.you, fight.cpu].entries()) {
      meters[index].balance.style.transform = 'scaleX(' + p.balance / 100 + ')';
      meters[index].legs.style.transform = 'scaleX(' + p.stamina / 100 + ')';
    }
    setText(get('clock'), String(Math.ceil(fight.time)));
    get('clock').style.color = fight.time < 3 ? 'var(--red)' : '';
    const opening = fight.you.counter > 0;
    const protectedRival = blocking(fight.cpu);
    setText(get('feedback'), mode === 'ready' ? 'Ready?' : opening ? 'Open!' : messageTime > 0 ? message : '');
    const charged = chargingSince !== null && performance.now() - chargingSince >= chargeTime * 1000;
    get('punch').classList.toggle('charged', charged);
    get('pad').classList.toggle('recovering', fight.you.tugCooldown > 0);
    get('punch').classList.toggle('counter', opening);
    setText(get('punch').querySelector('small')!, charged ? 'Release!' : opening ? 'Counter!' : 'Hold heavy');
    get('pad').classList.toggle('break', protectedRival && !fight.you.tugCooldown);
    let hint = 'Block late to counter';
    if (fight.cpu.action?.kind === 'heavy') hint = 'Lean back to dodge';
    if (protectedRival) hint = fight.you.tugCooldown ? 'Let them swing' : 'Tug to break guard';
    if (fight.you.stamina < 18) hint = 'Rest to refill stamina';
    if (opening) hint = 'Punch to counter!';
    setText(get('hint'), hint);
  }

  let previous = performance.now();
  function loop(now:number) {
    if (closed) return;
    const dt = Math.min(.065, (now - previous) / 1000);
    previous = now;
    if (!paused && !document.hidden && ring.open) {
      elapsed += dt;
      messageTime -= dt;
      if (mode === 'ready' && elapsed >= .91) {
        setMode('fight');
        notice('Biff!', .42);
        sound('click');
      }
      if (live()) {
        if (freeze > 0) freeze -= dt;
        else {
          const before = fight.effect;
          const steps = Math.ceil(dt * 60);
          for (let i = 0; i < steps; i++) step(fight, dt / steps, random);
          if (queuedFollowUp && !fight.you.action) {
            const kind = queuedFollowUp;
            queuedFollowUp = null;
            if (!fight.result && !fight.you.stun) attempt(kind);
          }
          if (before !== fight.effect) {
            const { effect, side } = fight.effect!;
            const strong = effect === 'Counter' || effect === 'Boom!';
            freeze = strong ? .083 : effect === 'Miss' ? 0 : .045;
            notice(effect === 'Hit' ? (side ? 'Nice!' : 'Ouch!') : effect);
            sound(effect === 'Miss' ? 'whoosh' : strong ? 'tackleBig' : 'tackle');
            const buzz = buzzFor(fight);
            if (buzz) haptic(buzz);
            if (!fight.you.charging && chargingSince !== null) releasePunch(true);
          }
          if (fight.result) finish(winner(fight.result));
        }
      }
      if (mode === 'ready' || live()) renderHUD();
      if (fight.result) {
        ending += dt;
        if (ending > .57 && mode === 'ending') { setMode('result'); back.focus(); }
      }
      view.draw(fight, mode, now / 1000, ending, elapsed);
    }
    frame = requestAnimationFrame(loop);
  }
  setMode('intro');
  start.autofocus = true;
  const closeDialog = showLandscapeDialog(ring, resetInput);
  const view = pitch(ring.querySelector<HTMLCanvasElement>('.ground')!, kits);
  frame = requestAnimationFrame(loop);
  return {close};
}
