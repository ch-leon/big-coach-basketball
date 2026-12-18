import type Phaser from 'phaser';

type Bolt = readonly [number, number][];

// The main bolt hits just behind the defender's shoulder. Shorter branches
// and the ground wave frame the fold without a full-screen flash.
const strike: Bolt = [[-18, -88], [8, -59], [-3, -60], [14, -39], [5, -41], [0, -16]];
const fork: Bolt = [[-4, -72], [-26, -57], [-17, -57], [-39, -33]];
const arc: Bolt = [[8, -46], [26, -43], [21, -39], [38, -25]];

export function hitHighlight(g: Phaser.GameObjects.Graphics, x: number, y: number, dir: number, age: number) {
  if (age < 0 || age >= 10) return;
  const plot = (dx: number, dy: number, w: number, h: number, color: number, alpha: number) =>
    g.fillStyle(color, alpha).fillRect(Math.round(x + dir * dx - w / 2), Math.round(y + dy), w, h);
  const power = Math.min(1, (6 - age) / 3);
  function trace(path: Bolt, scale: number) {
    for (let i = 1; i < path.length; i++) {
      const [ax, ay] = path[i - 1]!, [bx, by] = path[i]!;
      const steps = Math.ceil(Math.max(Math.abs(bx - ax), Math.abs(by - ay)) / 2);
      for (let j = 0; j < steps; j++) {
        const t = j / steps;
        const u = ax + (bx - ax) * t, v = ay + (by - ay) * t;
        const width = Math.max(1, Math.round(scale * power * (1 - t * .55)));
        plot(u, v, width + 6, 3, 0x4066ee, .33 * power);
        plot(u, v, width + 3, 3, 0x63dfff, .86 * power);
        plot(u, v, width, 2, 0xffffef, power);
      }
    }
  }
  if (power > 0) {
    trace(fork, 2); trace(arc, 2); trace(strike, 6);
  }
  const t = age / 10;
  const radius = 8 + 40 * (1 - (1 - t) ** 2);
  for (let i = 0; i < 55; i++) {
    if ((i + Math.floor(age)) % 7 === 0) continue;
    const a = i * Math.PI * 2 / 55;
    plot(Math.cos(a) * radius, Math.sin(a) * radius * .39, 4, t < .5 ? 2 : 1,
      i % 3 ? 0x97eeff : 0xffffed, 1 - t);
  }
  for (let i = 0; i < 13; i++) {
    const a = 2.4 * i;
    const u = radius * Math.cos(a), v = radius * Math.sin(a) * .36 - 4 * t * (1 - t) * (9 + i % 5 * 6);
    plot(u, v, 2, 3, 0xffd35a, 1 - t);
  }
}
