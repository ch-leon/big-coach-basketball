// src/ui/openers/night.ts — lights out: the ground goes dark, spotlights find each side, then its key man, and
// the towers bang on one after another as the riff lands.
import { beam, fireworks, FIREWORKS_S, rect } from './pixels';
import { bust, halfLine, lowLine, man, middle, names, placing, plate, SIDES, skipWide, strap, type Frame, type Look } from './show';
import { BLEED, clamp01, easeOut, FIRE, glow, INK, land, lerp, scatter, shakeAt, type Stage } from './stage';
import { occasion } from './shed';

const DARK = '#03060f';
/** When each light tower comes on after the riff, left to right. */
const TOWERS = [0, 0.36, 0.18, 0.54] as const;

function dark(f: Frame, alpha: number): void {
  const { g, w, h } = f.s; g.globalAlpha = f.ground ? alpha : 1; rect(g, -BLEED, -BLEED, w + BLEED * 2, h + BLEED * 2, DARK); g.globalAlpha = 1;
}
const flare = (s: Stage, u: number, colour: string): void => { if (u >= 0) s.wash(colour, 0.5 - u * 3.5); };

export const night: Look = {
  cards(f) {
    const { s, show, cast, t } = f; const b = show.beats; const { w, h } = s; const tint = { home: glow(show.home.colour), away: glow(show.away.colour) };
    s.begin(t, shakeAt(t, [[b.hit, 3], [b.home, 2], [b.away, 2], [b.v, 1.5], [b.men, 2], [b.hush, 2]]));
    if (t < b.hit) { if (!f.ground) dark(f, 1); s.flush(); return; }
    const floor = h - 10; const sway = Math.round(Math.sin(t * 1.7) * 10); const quiet = t >= b.hush;
    dark(f, quiet && show.kind === 'full' ? 0.98 : 0.93); // the score bug behind must not show through
    if (t < b.men || show.kind !== 'full') {
      for (const side of SIDES) {
        const away = side === 'away'; const beat = b[side]; const u = t - beat; const lamp = away ? w - 30 : 30;
        const x = away ? Math.round((w / 2 + w - skipWide(s) + 24) / 2) : Math.round((w / 2 + s.left) / 2); const cx = away ? Math.round(w * 0.75 - s.right / 2) : x; const room = w / 2 - (away ? s.right : s.left);
        if (u < 0) { beam(s.g, lamp, w / 2 + Math.sin(t * 4 + (away ? 3 : 0)) * w * 0.4, h * 0.84 + Math.cos(t * 5) * 14, 36, tint[side], 1); continue; }
        beam(s.g, lamp, x, floor, 92, tint[side], quiet ? 0.6 : 1); beam(s.g, x + sway, x, floor, 74, '#ffffff', quiet ? 0.3 : 0.55);
        for (const [i, dx, y] of [[3, -68, -6], [4, 68, -6], [1, -36, -2], [2, 36, -2], [0, 0, 4]] as const) man(s, cast.man(side, i, 0), x + dx, floor + y, away);
        names(f, side, cx, Math.round(h * 0.17), tint[side], room - 24, land(t, beat + 0.08, 0.12));
        placing(f, side, cx, Math.round(h * 0.17) + Math.round(s.css(82)), room - 30);
        flare(s, u, tint[side]);
      }
      if (show.score !== null) middle(f, Math.round(w / 2), Math.round(h * 0.56));
      occasion(f);
      halfLine(f);
    } else if (t < b.keys) {
      for (const [i, side] of SIDES.entries()) {
        const beat = i ? b.plates[1] - 0.3 : b.men; const u = t - beat; if (u < 0) continue;
        const x = i ? Math.round(w * 0.74) : Math.round(w * 0.26);
        beam(s.g, x + sway * 2, x, h - 4, 104, tint[side], 1); beam(s.g, x - sway, x, h - 4, 60, '#ffffff', 0.4);
        bust(s, cast.face(side, u > 0.3), x + (i ? -1 : 1) * Math.round(u * 3), h + 2, !!i);
        flare(s, u, tint[side]);
      }
      plate(f, 'home', Math.max(b.plates[0] - 0.5, b.men + 0.3)); plate(f, 'away', b.plates[1]);
    } else if (!quiet) { // thrown onto the grass, like an arena floor
      beam(s.g, 30, w * 0.34, h * 0.94, 150, tint.home, 0.55); beam(s.g, w - 30, w * 0.66, h * 0.94, 150, tint.away, 0.55);
      const k = easeOut((t - b.keys) / 0.15);
      s.say('KEYS TO THE GAME', w / 2, Math.round(h * 0.13), 32, FIRE, { zoom: lerp(1.5, 1, k), alpha: k });
      show.keys.forEach((text, i) => { const at = b.lines[i] ?? b.mick; const u = t - at; if (u >= 0) s.say(text, w / 2, Math.round(h * (0.31 + i * 0.155)), 23, u < 0.1 ? '#fff3b0' : '#ffffff', { font: 'label', max: w - 48 - Math.max(s.left, s.right) * 2, shadow: INK, zoom: lerp(1.12, 1, easeOut(u / 0.2)) }); });
      const u = t - b.mick; const low = lowLine(s); if (u >= 0) strap(s, `Mick: ${show.mick}`, low.x, Math.round(h * 0.82), 17, easeOut(u / 0.2), { font: 'body', bg: '#f4f1e8', colour: INK, max: low.max });
    }
    if (quiet) { // phones in the crowd, and one lamp warming up
      const k = clamp01((t - b.hush) / (b.go - b.hush));
      for (let i = 0; i < 46; i++) if (scatter(i, Math.floor(t * 9)) > 0.8) rect(s.g, scatter(i, 2) * w, 4 + scatter(i, 3) * h * 0.86, 2, 2, '#ffffff');
      if (show.kind === 'full') beam(s.g, w / 2, w / 2, h - 8, 30 + k * 40, '#fff4cf', 0.35 + k * 0.7);
    }
    s.flush();
  },
  burst(f, u) {
    const { s, show, t } = f; const { g, w, h } = s;
    if (u > FIREWORKS_S) { s.begin(t, 0); return; }
    s.begin(t, shakeAt(u, [[0, 7], [0.18, 3], [0.36, 3], [0.54, 3]]));
    const lit = TOWERS.filter((at) => u >= at).length / TOWERS.length;
    if (lit < 1) dark(f, (1 - lit) * 0.8);
    TOWERS.forEach((at, i) => { const v = u - at; const x = w * (0.1 + i * 0.267); if (v >= 0 && v < 1.5) beam(g, x, lerp(x, w / 2, 0.3), h - 4, 110, '#fff4cf', 1.2 * (1 - v / 1.5)); });
    fireworks(s, u, [show.home.colour, '#ffffff', show.away.colour, '#ffd84a']);
    s.flush();
    for (const at of TOWERS) if (u >= at) s.wash('#ffffff', (at ? 0.35 : 0.95) - (u - at) / 0.2);
  },
};
