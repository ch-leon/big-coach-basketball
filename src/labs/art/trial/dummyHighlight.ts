import { PixelBuffer } from '../../../art/pixel';

// Pop-up tackle bag with a stitched face and a padded target on the chest.
// Its base stays planted while the defender knocks it flat and it springs up.
const bag = new PixelBuffer(20, 33);
bag.sprite([
  '......########......',
  '....##wwwwwwww##....',
  '...#wlllllllllls#...',
  '..#wlllllllllllsb#..',
  '.#wlll#ll#ll#ll#sb#.',
  '.#wllll##llll##lsb#.',
  '.#wllll##llll##lsb#.',
  '.#wlll#ll#ll#ll#sb#.',
  '.#llllllloolllllsb#.',
  '.#lllllooooollllsb#.',
  '..#ll#lllllll#lsb#..',
  '..#lll#######llsb#..',
  '...#lll#l#l#llsb#...',
  '....##ssssssbb##....',
  '......########......',
  '....##rrrrrrrr##....',
  '..##rrrppppprrrr##..',
  '.#rppppwwwwwppprrd#.',
  '.#rpwwwwwwwwwwwprd#.',
  '.#rpwwrrrrrrrwwprd#.',
  '.#rpwwrrwwwrrwwprd#.',
  '.#rpwwrrwwwrrwwprd#.',
  '.#rpwwrrrrrrrwwprd#.',
  '.#rpwwwwwwwwwwwprd#.',
  '.#rppppwwwwwppprrd#.',
  '.#rrrrpppppprrrrdd#.',
  '..#dddddddddddddd#..',
  '...##############...',
  '......#gggggg#......',
  '...###bbbbbbbb###...',
  '..#gggggggggggggg#..',
  '.#bbbbbbbbbbbbbbbb#.',
  '..################..',
], { '#': 0x23192e, w: 0xfffee9, l: 0xffd577, s: 0xe79941, b: 0x583343, o: 0xdf692b,
  r: 0xdf2241, p: 0xff5856, d: 0x872039, g: 0x8793ab }, 0, 0);

export function dummyHighlight(b: PixelBuffer, frame: number) {
  if (frame < 4 || frame >= 37) return;
  const open = Math.min(1, (frame - 3) / 4, (37 - frame) / 5);
  const swing = Math.max(0, frame - 12);
  const angle = swing <= 9 ? 1.32 * Math.sin(swing * Math.PI / 18)
    : 1.32 * Math.cos((swing - 9) * .38) * Math.exp((9 - swing) * .16);
  const c = Math.cos(angle), s = Math.sin(angle);
  const x = 132 + Math.round(12 * Math.max(0, 1 - frame / 12));
  const y = 106;
  b.fillRect(x - 15, y - 2, 31, 5, 0x182628, .4 * open);
  for (let dy = -64; dy <= 17; dy++) for (let dx = -39; dx <= 59; dx++) {
    const u = Math.floor(10 + (dx * c + dy * s) / 1.6);
    const v = Math.floor(32 + (dy * c - dx * s) / (1.83 * open));
    if (u < 0 || u >= 20 || v < 0 || v >= 33) continue;
    const p = bag.get(u, v);
    if (p.alpha) b.set(x + dx, y + dy, p.color, open);
  }
  if (swing > 0 && swing < 10) for (let i = 0; i < 6; i++) {
    const a = -2.65 + i * .57;
    const r = 10 + swing * 1.8;
    const ray = (len: number) => [x + Math.cos(a) * len, y - 44 + Math.sin(a) * len] as const;
    b.line(...ray(r), ...ray(r + 7), 0xffef80, 1 - swing / 10);
  }
}
