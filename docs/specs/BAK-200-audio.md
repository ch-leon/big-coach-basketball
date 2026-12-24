# BAK-200 — Add sound effects and music

> **Recordings, not synthesis (23 Dec 2026, #635).** Every sound effect and the crowd bed is now a CC0
> recording in `public/audio/sfx/`, cut by `scripts/sfx-cuts.sh`; sources and licences are in
> [audio credits](../audio-credits.md). `SFX_PRESETS`, the oscillators and the noise buffers are gone.
> What replaced them is in "Recorded sounds" at the end; where this spec describes a synthesised sound,
> it is history. The [decision](../project/records/decision-log/sound-effects-are-cc0-recordings.md).
>
> **Scrum Call (23 Dec 2026).** A second track of Leon's plays over the [match intros](match-intros.md):
> before kick-off, and as the sides run back on for the second half. The anthem's walk-out riff is now for
> finals only. Each cue's `hit` in `MUSIC_CUES` is timed to the run-out.
> All three cuts now start with the band already in (#1784), and the next match's track loads ahead of it.
>
> **The anthem (18 Dec 2026, #977).** Music is back, only at the big moments: Leon's stadium-rock
> anthem loops on the title screen (`src/fx/titleMusic.ts`, streamed), and cuts of it play at the
> coached club's kick-off (the walk-out), after a win (in place of the synth win sting) and when a
> Grand Final is won (`MUSIC_CUES` in `src/fx/audio.ts`). Nothing plays under the play or on the club
> screens. Files: `public/audio/music/`, cut by `scripts/music-cuts.sh`. The decision and the
> music's licence: [decision log](../project/records/decision-log/anthem-music-plays-only-at-the-big-moments.md).
>
> **Music removed (7 Dec 2026, #977).** The two chiptune loops below (grounds and match), their
> scheduler, `playMusic` / `stopMusic` and the music bus are gone: the game plays no background music
> anywhere. Sound effects, the crowd bed, the full-time stings and the spoken-commentary experiment are
> unchanged, and the one volume slider and mute switch still cover all of them. A replacement soundtrack
> is undecided (#977). The music parts of this spec are kept below as history only.
**Linear:** https://linear.app/bakinglions/issue/BAK-200/add-sound-effects-and-music | **Priority:** Medium | **Work unit:** WU-13

## Problem
The game is silent. We need background music (grounds theme + match theme) and SFX for key
moments (build placement, income, crowd cheer, tackle, try, UI clicks), plus volume/mute
controls that persist. Per ARCHITECTURE §4 principle "no binary assets in the repo", we
cannot ship audio files. All audio must be **synthesised at runtime** with the WebAudio API.

## Proposed solution
Add `src/fx/audio.ts` (owned by WU-13) exporting an `AudioEngine` class that owns a single
`AudioContext`. Because browsers block audio before a user gesture, the context starts
`suspended` and is `resume()`d on the first pointer/key event. SFX are short procedurally
generated presets; music is two chiptune loops scheduled by a lookahead scheduler for gapless
looping. The engine subscribes to `bus` events (ARCHITECTURE §5) and plays the mapped sound.
Volume/mute live in `state.settings` (ARCHITECTURE §4) and are persisted by the existing save
system automatically — audio.ts only reads/writes via the store. A self-contained settings
popup (DOM, mounted into `#ui-root`) exposes a volume slider and mute toggle.

`main.ts` (orchestrator-owned) will call `initAudio()` and `initAudioUi()` once at boot.

## Affected files
- Create: `src/fx/audio.ts`
- Test: `tests/fx/audio.test.ts`
- Modify: `src/main.ts` — orchestrator wires `initAudio()` + `initAudioUi()` (out of this WU's ownership; noted for integration)

## Key interfaces & behaviour
```ts
export type SfxName = 'click' | 'coin' | 'build' | 'cheer' | 'tackle' | 'try';

export class AudioEngine {
  constructor(ctx?: AudioContext);          // ctx injectable for tests (mock)
  resume(): Promise<void>;                   // called on first gesture; no-op if running
  setVolume(v: number): void;                // 0..1, clamps, writes state.settings.volume
  setMuted(m: boolean): void;                // writes state.settings.muted
  playSfx(name: SfxName): void;              // no-op if muted or ctx suspended
  playMusic(track: 'grounds' | 'match'): void; // crossfades; idempotent per track
  stopMusic(): void;
  dispose(): void;                           // stop scheduler, close ctx, bus.off all
}

export function initAudio(): AudioEngine;    // singleton; subscribes to bus (below)
export function initAudioUi(): void;         // mounts settings popup into #ui-root
```

SFX synthesis (master gain = `state.settings.muted ? 0 : volume`):
- `click`: square osc 660Hz, 40ms, fast decay envelope.
- `coin`: two sine notes 988Hz→1319Hz, 70ms each, rising.
- `build`: white-noise buffer through lowpass ~400Hz, 120ms "thud", short attack.
- `cheer`: white noise through bandpass sweeping 300→2000Hz, 900ms swell envelope.
- `tackle`: sine 90Hz + noise burst, 150ms, sharp attack low thump.
- `try`: 4-note square arpeggio (C-E-G-C', 90ms/note) fanfare.

Music: precomputed note arrays (freq+duration), two loops of 8 bars @ ~120BPM. A lookahead
scheduler runs `setInterval(25ms)`, scheduling notes ≤100ms ahead against `ctx.currentTime` so
loop wrap is sample-accurate and **gapless**. `grounds` = cheerful square lead + triangle bass;
`match` = driving faster loop. `playMusic` fades current out (150ms) and the new in.

Bus subscriptions (ARCHITECTURE §5 payloads):
- `'facility:placed'` → `playSfx('build')`
- `'money:changed'` → if `payload.delta > 0` → `playSfx('coin')`
- `'match:event'` → `kind==='try'`→`try`; `'big-hit'`→`tackle`; `'tackle'`→`tackle`
- `'ui:notify'` → `playSfx('click')`
- `'match:started'` → `playMusic('match')`; `'match:finished'` → `playMusic('grounds')`

Settings popup: pixel-styled (reuse `src/ui/dom.ts` helpers where available), a range input
`0..100` bound to `setVolume(v/100)` and a checkbox bound to `setMuted`. Initial control state
reads `getState().settings`. Toggling either calls the store `setState` so save picks it up.

## Edge cases & risks
- Autoplay policy: never create/resume context before a gesture; register a one-time
  `pointerdown`/`keydown` listener that calls `resume()` then removes itself.
- Muted at boot: master gain 0, but scheduler still runs so unmute is instant.
- `AudioContext` unavailable (old browser / test env): guard construction; all methods no-op.
- Tab backgrounded: `setInterval` may throttle → schedule far enough ahead (100ms) to tolerate.
- Do not leak: `dispose()` clears interval, `bus.off`s every handler, closes context.
- Volume must be clamped to `[0,1]`; slider is `[0,100]` → divide.

## Acceptance criteria
- *(Removed 7 Dec 2026, #977.)* Music loops with no audible gap at the wrap point; switching grounds↔match crossfades.
- Each mapped bus event triggers the correct SFX exactly once per emission.
- Mute and volume changes persist across reload (via `state.settings` + existing save).
- No audio starts before a user gesture (no console autoplay warnings).
- `npm run build` passes strict; `tests/fx/audio.test.ts` green using a mocked AudioContext.

## Out of scope
- Real recorded audio assets, positional/spatial audio, per-SFX volume mixing UI.
- Phaser's sound manager (we use raw WebAudio, not Phaser sound).

## Match audio changes (tracker #626)

### Tries for and against (#634)
`match:event` `try` is no longer one sound for every side. The engine learns who is coached from
`match:started`: if either sheet's `clubId` equals `GameState.clubId` it is a coached match
(`coaching` true, cleared on `match:finished` / `match:parked`). A try whose `teamId` is the coached
club plays `try` + `cheer`; the other side's try plays `groan` (low falling sawtooth + dull noise) and no
jingle. With no `match:started` (the match lab) nobody is coached and both sides' tries get the fanfare and cheer;
the lab emits no start event, so "home is ours" there would need one (not added: it would wake the overlay and tutorial).
Pure mapping: `sfxForTry(ours)`.

### Resume and limiter (#636)
The unlock is `installAudioUnlock(engine, window, document, onUnlocked)`: pointerdown, keydown, touchend and
click, kept armed until `ctx.state === 'running'` (a gesture that leaves it suspended does not stand it down).
A `statechange` to `suspended` / `interrupted` (Safari's call and lock-screen state), or `visibilitychange`
back to visible with the context not running, calls `resume()` and re-arms the listeners. `playSfx` now
returns unless the context is `running`. The master gain feeds a `DynamicsCompressor` (threshold -10 dB,
knee 8, ratio 12, attack 3 ms, release 250 ms) that feeds the destination, so the crowd + tackle + cheer do not clip.
Reported from reading the code; not reproduced on an iPhone. The re-arm logic is covered by a unit test with
fakes; on-device confirmation (lock the phone or take a call, come back, tap) is still owed.

### Match sound (#635)
*(Superseded by "Recorded sounds" below; the event map and the crowd's behaviour still stand.)*

**Event to sound** (`soundsForMatchEvent`, from `match:event`): `kickoff` whistle; `kick` (every kind, 40/20
included) boot; `conversion` / `penalty-goal` / `field-goal` boot then `goal` (ting) or `miss` 0.25 s later;
a clean break (`match:clean-break`, #638, about 3 a match) the whoosh, while a `break` the sim counts is silent; `tackle` the 90 Hz thump at 0.6 gain; `big-hit` the louder, lower `tackleBig` (62 to 45 Hz);
`half-time` (golden point too) and `full-time` `whistleLong` + `siren`; `sin-bin` whistle; `try` as #634.
A new bus event `match:penalty` (emitted by the live playback and the lab for a sim `penalty`; the contract
`MatchEvent` has no penalty kind, and adding one would change results) plays the whistle. Tackle sounds get a
pitch nudge of about +-7% from `pitchVariation(counter)`: a hash of a count, never the sim's RNG.

**Crowd bed.** Looping 3 s noise buffer through a low-pass into the master gain. It starts on `match:started`
(or on the first `match:event` when the context is running, which covers the lab) and fades out at `match:finished`
(2.5 s). Steady level `crowdLevel(x, momentum)` = 0.10 + 0.22 x (how far inside 30 m of either try line the last
event's `x` is) + 0.10 x |momentum|/100; the gain node gets that times `CROWD_OUT` (0.35, noise is dense).
Position is the last `match:event`'s `x` (tackles and set starts arrive every few seconds); momentum is folded from
the same events as the recorder (`applyMomentumEvent`, decay at `set-start`). Swells on top, decaying over about
2 s: try 0.4 (0.14 for a try against), clean break 0.22, any other break 0.06, big hit 0.08, goal 0.10. The filter opens with the level.
~~Music sits behind a `musicBus` gain that drops to 0.4 while the crowd is up.~~ (No music since #977.)

**Full time.** `full-time` event: whistle and siren. `match:finished`: the coached side's win, draw or loss
sting (`stingWin` / `stingDraw` / `stingLoss`) 1.4 s later. *(Until #977 removed the music:)* After a win or draw the grounds track returns after
3.5 s; after a loss the music stops and the grounds track waits for the next `ui:openScreen` or `week:advanced`,
so a loss never crossfades to the cheerful tune. (`match:finished` fires at the whistle, so "held until the
full-time card is dismissed" is approximated by that wait, not tied to the card.)

`SFX_GAP` still applies per sound name, so Skip does not stack sounds. Mute (master 0 and `playSfx` guard) and a
non-running context silence all of it; the crowd does not start unless the context is running.
**The lab does not initialise audio** (`main.ts` boots it before `initAudio`), so none of this plays in `#lab`
until `bootLab` creates a state and calls `initAudio()`.

## Recorded sounds (#635, 23 Dec 2026)

- **Table.** `SFX_SAMPLES` maps each `SfxName` to its files and level. The files are cut to one peak, so the
  table is the mix. Sounds heard often have several takes and play them in turn.
- **Loading.** All of them load when audio first wakes (about 830 KB, precached by the service worker), or
  on unmuting if the game was muted. A sound whose file has not arrived is dropped, not played late; a file
  that fails is asked for again after 2 s, then 4 s, doubling to a minute. Off under browser automation, like the music.
- **The stands have one voice.** Roar, cheer, ooh, groan and applause fade each other out over 0.4 s, so a
  skipped match is one reaction. They sit on the crowd's bus, so commentary ducks them.
- **Kicks at goal.** The posts' "ting" is gone: the stands answer 0.6 s after the boot. Ours over is a cheer
  and a miss an ooh; theirs over is a quieter groan and a miss a quieter cheer (`crowdForGoalKick`).
- **Tries and full time.** Our try is the roar (no fanfare, and the separate `cheer` is gone). A draw is
  applause and a loss the groan. A win is still the anthem, with the roar if the file will not play.
- **Crowd bed.** `CROWD_LOOP`: a 20.01 s loop of two real matches, evened out so no single clap comes round.
  The level still follows the ball and momentum; `CROWD_OUT` is 1.2, and `crowdCutoff` opens the low-pass
  from about 3 kHz at rest to 11 kHz at full noise.
- **Fixed on the way.** The bed used to start at full gain and drop over 0.7 s, a hiss at every kick-off.
- **Checked** in Chromium by recording the engine through a scripted passage: crowd at rest about -32 dB,
  a tackle -16, our try -12, and no clipping.
- **Leon's listen (23 Dec 2026).** Happy with the sounds, bar one: a kick being caught sounded bad. Nothing played
  at a catch. What he heard was the crowd: the ball's place is only read on events, so a long kick moved it 60 m
  at the catch and the bed rose 5 dB (9 at most) in 0.8 s, with its low-pass jumping open at once, because its
  ramp ran from the last event instead of from now. The steady level now takes `CROWD_EASE` (4 s) to follow the
  ball and the filter ramps from now; swells are as fast as before.
- **The catch.** A kick taken on the full (`match:kick-caught`, read by the view's `kickCaught`) is a ball into
  hands: `catch`, three takes. A scoop off the ground is silent. Presentation only, not a contract event.
  Leon listened to both changes the same day and is happy.
