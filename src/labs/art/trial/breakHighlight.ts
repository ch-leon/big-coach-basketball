import { noise2, type PixelBuffer } from '../../../art/pixel';

const { cos, sin, round, PI } = Math;
const birdColours = {
  '#': 0x382523, m: 0xae632c, s: 0xe9a333, y: 0xffcf46,
  l: 0xffed80, w: 0xfff7bc, o: 0xff8f39, r: 0xcd552b,
};
const bird = [
  '.........####....',
  '........#llly#...',
  '.......#lwlyly#..',
  '.##....#lyl#ly#..',
  '#sy#####yyy#yy##.',
  '.#syyyyyyyyyoor#',
  '..#ssyyyyyyyr##..',
  '...##ssyyyyy#....',
  '.....###ss##.....',
  '........##.......',
];
const wings = [
  ['..##...', '.#ly#..', '#llyy#.', '#yyyys#', '.#syys#', '..##s#.', '....#..'],
  ['.####..', '#llyy#.', '.#yyys#', '..#ss#.', '...##..'],
  ['..####.', '.#syyy#', '#syys#.', '#sys#..', '.###...'],
];
const glint = [
  '..#..',
  '..l..',
  '#lwl#',
  '..l..',
  '..#..',
];

function groundStrike(b: PixelBuffer, age: number) {
  if (age >= 20) return;
  const alpha = Math.min(1, (20 - age) / 6);
  const spread = Math.min(1, .5 + age / 6);
  // A short scrape under the planted face, with torn green sod along the lip.
  const gouge = [
    [-13, 5], [-22, 17], [-29, 29], [-30, 36], [-25, 37],
    [-29, 32], [-23, 31], [-20, 25], [-14, 19], [-10, 11],
  ];
  gouge.forEach(([left, width], j) => {
    const x = 124 + round(left * spread);
    const y = 108 + j;
    const w = round(width * spread);
    b.fillRect(x, y, w, 1, j < 3 ? 0x668542 : j < 7 ? 0x523c2b : 0xa47142, alpha);
    if (j >= 3 && j <= 7) {
      b.fillRect(x + 3, y, w - 7, 1, j < 6 ? 0x342d26 : 0x6e4931, alpha);
      b.fillRect(x + w - 5, y, 3, 1, j % 2 ? 0xa8bd54 : 0xd1c467, alpha);
    }
  });
}

function debris(b: PixelBuffer, age: number, foreground: boolean) {
  for (let i = 0; i < 13; i++) {
    if ((i % 2 === 0) !== foreground) continue;
    const u = (age - i % 3) / (8 + noise2(i, 4) * 6);
    if (u < 0 || u >= 1) continue;
    const angle = (i + .3) * 2 * PI / 13;
    const travel = 5 + 27 * u;
    const x = round(124 + cos(angle) * travel);
    const y = round(106 + sin(angle) * travel * .25 - 4 * u * (1 - u) * (10 + noise2(i, 5) * 15));
    const alpha = Math.min(1, (1 - u) * 4);
    const width = i % 3 === 0 ? 5 : 3;
    b.fillRect(x - 1, y + 1, width, 2, 0x483626, alpha);
    b.fillRect(x, y, width - 1, 2, 0x9a643a, alpha);
    b.line(x, y, x + width - 2, y, i % 3 ? 0xb0c75b : 0xe2ad67, alpha);
  }
}

function dust(b: PixelBuffer, age: number, foreground: boolean) {
  const puffs = foreground ? [-31, -25, 22, 27] : [-19, -8, 4, 17];
  puffs.forEach((offset, i) => {
    const u = (age - i % 3) / (9 + i * 1.5);
    if (u < 0 || u >= 1) return;
    const x = round(124 + offset * (.68 + u * .72));
    const y = round(106 + (foreground ? 8 : -3) - 8 * u);
    const r = 2 + round(4 * sin(PI * u));
    const alpha = .85 * (1 - u);
    b.fillRect(x - r + 2, y - r, 2 * r - 3, 1, 0xf4d99c, alpha);
    b.fillRect(x - r, y - r + 1, 2 * r + 1, 2, 0xe6bb80, alpha);
    b.fillRect(x - r, y - r + 3, 2 * r + 1, r - 1, 0xc69666, alpha);
    b.fillRect(x - r + 1, y + 2, 2 * r - 1, 1, 0xa57654, alpha);
  });
}

function flock(b: PixelBuffer, frame: number, foreground: boolean) {
  const rise = Math.max(0, frame - 25);
  const orbit = (frame - 16) * .37;
  const centerX = 119 - rise * 1.05;
  const centerY = 66 - rise * 2.35;
  for (let i = 0; i < 3; i++) {
    const angle = orbit + i * 2 * PI / 3;
    const glintAngle = angle - PI / 3;
    const isFront = sin(angle) >= 0;
    if ((sin(glintAngle) >= 0) === foreground) {
      const x = round(centerX + 30 * cos(glintAngle));
      const y = round(centerY + 8 * sin(glintAngle));
      b.sprite(glint, birdColours, x - 2, y - 2);
      b.set(x + (i % 2 ? 4 : -4), y + 3, 0xffed80);
    }
    if (isFront !== foreground) continue;
    const flip = sin(angle) > 0;
    const x = round(centerX + 26 * cos(angle));
    const y = round(centerY + 8 * sin(angle));
    const flap = [0, 1, 2, 1][(Math.floor(frame / 2) + i) % 4]!;
    b.sprite(bird, birdColours, x - 8, y - 5, flip);
    b.sprite(wings[flap]!, birdColours, x - (flip ? 1 : 5), y + [-7, -1, 0][flap]!, flip);
  }
}

export function breakHighlight(b: PixelBuffer, frame: number, layer: 'under' | 'over'): void {
  const foreground = layer === 'over';
  if (frame >= 12 && frame < 32) {
    const age = frame - 12;
    if (!foreground) groundStrike(b, age);
    dust(b, age, foreground);
    debris(b, age, foreground);
  }
  if (frame >= 16 && frame <= 34) flock(b, frame, foreground);
}
