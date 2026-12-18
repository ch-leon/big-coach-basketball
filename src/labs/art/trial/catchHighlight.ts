import type Phaser from 'phaser';

const WING_WIDTH = 38;
const SHOULDER_ROW = 24;
const WING_COLORS = {
  '.': 0x1a7589,
  c: 0x5fd2e0,
  '#': 0xdbfcff,
  '*': 0xfffff8,
  '+': 0xffcd67,
};

// Right wing at full extension, with overlapping coverts and stepped primary tips.
const WING = [
  '                                    .',
  '                                  ..+.',
  '                               ...c+c.',
  '                             ...c+++.',
  '                           ...c#++#c.',
  '                          ..c#++##c..',
  '                        ...#######..',
  '                      ...+++#####c....',
  '                    ...++++####cc...+.',
  '                   ..+++++.###cc..c++',
  '                 ..++++*#####cc..c++.',
  '                .##*****#.##c..c#++c.',
  '               .#**+***#.#cc..c##cc.',
  '             .##*++**###.cc.c###cc..',
  '            .##++++*###.c.cc##ccc.c.',
  '           .#*+++**###.c.c###ccc.cc.',
  '         .##++++**##..ccc##ccc.cc#c.',
  '        .#*++*****#..cc###ccc.c##c.',
  '      .#*********#..c###ccc..####..',
  '   .##**+++*####...###cccc.c####c.',
  '  .#**++++*####..####ccc..####cc..',
  ' .#*+++++*####..###ccc.cc####cc..',
  '.***+++***#+#..cccccccc####c#cc.',
  '***++***+++#..cccccc########cc.',
  '***+**#++++#.ccccc#####c####c..',
  '#*+***+++##.ccc#####cc#####cc.',
  '#****##+##.cccccccc######ccc..',
  ' .##*###..ccccc##########cc..',
  ' ..####..ccc############cc..',
  '  ......ccccccccc#######c.',
  '  .cccccc##############c..',
  '   .c#c#############ccc..',
  '   .cc############ccc..',
  '    .c###########ccc..',
  '    ..c#########c...',
  '     ..ccc#ccccc.',
  '       .ccccc...',
  '        .....',
];

type Span = { column: number; top: number; height: number };

// Vertical runs can keep their shape as the wingtip sweeps up or down.
const wingSpans = Object.entries(WING_COLORS).map(([ink, color]) => {
  const spans: Span[] = [];
  for (let column = 0; column < WING_WIDTH; column++) {
    for (let row = 0; row < WING.length; row++) {
      if (WING[row][column] !== ink) continue;
      const top = row;
      while (WING[row + 1]?.[column] === ink) row++;
      spans.push({ column, top, height: row - top + 1 });
    }
  }
  return { color, spans };
});

// [extension, tip slope, opacity] from the plant through the landing.
const WING_POSES = [
  [.32, .18, 0],
  [.64, -.16, .8],
  [.89, -.28, 1],
  [.96, -.08, 1],
  [.94, .15, 1],
  [.91, .67, .94],
  [.84, .76, .75],
  [.66, .51, .4],
  [.48, .24, 0],
];

const SHED_FEATHERS = [
  { side: -1, start: -.8, offset: 33, rise: -8, drift: 8 },
  { side: 1, start: -.2, offset: 35, rise: -10, drift: 9 },
  { side: -1, start: .7, offset: 25, rise: 4, drift: 5 },
  { side: 1, start: 1.25, offset: 25, rise: 8, drift: 6 },
];

/** Draw the high-ball catch wings from match time so pauses and replay seeks are exact. */
export function catchHighlight(
  g: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  age: number,
  lift: number,
): void {
  if (age < -4 || age >= 5) return;
  const wingX = Math.round(x);
  const wingY = Math.round(y - lift - 16);

  if (age < 4) {
    const frame = age + 4;
    const index = Math.floor(frame);
    const fraction = frame - index;
    const [fromScale, fromSlope, fromAlpha] = WING_POSES[index];
    const [toScale, toSlope, toAlpha] = WING_POSES[index + 1];
    const scale = fromScale + (toScale - fromScale) * fraction;
    const slope = fromSlope + (toSlope - fromSlope) * fraction;
    const alpha = fromAlpha + (toAlpha - fromAlpha) * fraction;

    for (const { color, spans } of wingSpans) {
      g.fillStyle(color, alpha);
      for (const { column, top, height } of spans) {
        const left = Math.round(column * scale);
        const right = Math.round((column + 1) * scale);
        if (left === right) continue;
        const rowY = wingY + top - SHOULDER_ROW + Math.round(left * slope);
        g.fillRect(wingX + 4 + left, rowY, right - left, height);
        g.fillRect(wingX - 3 - right, rowY, right - left, height);
      }
    }
  }

  for (const { side, start, offset, rise, drift } of SHED_FEATHERS) {
    const elapsed = age - start;
    if (elapsed < 0) continue;
    const alpha = Math.min(1, (5 - age) / 2.5);
    const featherX = wingX + side * Math.round(offset + drift * elapsed / 5);
    const featherY = Math.round(y - 30 + rise + elapsed * (2 + .7 * elapsed));
    g.fillStyle(0x5fd2e0, alpha).fillRect(featherX - 1, featherY + 1, 3, 1);
    g.fillStyle(0xfff9df, alpha).fillRect(featherX, featherY, 2, 1);
    g.fillStyle(0xffcd67, alpha).fillRect(featherX - side, featherY + 2, 1, 1);
  }
}
