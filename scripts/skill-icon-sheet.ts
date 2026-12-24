// Offline review for #1426 and #1427. Run from the repo root and view the PNG at 100%.
//   npx vite-node scripts/skill-icon-sheet.ts /tmp/skill-icons.png
//   npx vite-node scripts/skill-icon-sheet.ts /tmp/gear-icons.png --gear
import { writeFileSync } from 'node:fs';
import { drawText, textWidth } from '../src/art/match/font';
import { luminance } from '../src/art/match/kit';
import { hexToInt, PixelBuffer } from '../src/art/pixel';
import { drawGearIcon } from '../src/art/gearIcons';
import { GEAR } from '../src/data/gear';
import { drawSkillIcon, type SkillIcon } from '../src/art/skillIcons';
import { COLOR_TOKENS } from '../src/ui/tokens';
import { encodePng } from './lib/png.mjs';

const captions: Record<SkillIcon, string> = {
  speed: 'Speed', strength: 'Strength', stamina: 'Stamina', handling: 'Handling',
  shooting: 'Kicking', hoopsIQ: 'Hoops IQ', defence: 'Defence', captain: 'Captain',
  ball: 'Ball', cone: 'Cone', tacklePad: 'Tackle pad', cornerFlag: 'Corner flag',
};
const gear = process.argv.includes('--gear');
const icons = gear
  ? GEAR.map(({ id, name }) => ({ name, large: drawGearIcon(id, 48), small: drawGearIcon(id, 16) }))
  : (Object.keys(captions) as SkillIcon[]).map(key =>
      ({ name: captions[key], large: drawSkillIcon(key, 48), small: drawSkillIcon(key, 16) }));
const column = gear ? 212 : 116, gutter = 156, section = 388;
const sheet = new PixelBuffer(gutter + icons.length * column + 20, 80 + section * 2);
const navy = hexToInt(COLOR_TOKENS.panel), paper = 0xfbf6e8, mint = 0xa4fad3;

function label(text: string, x: number, y: number, colour: number, scale = 2) {
  drawText(text, (u, v) => sheet.fillRect(x + scale * u, y + scale * v, scale, scale, colour));
}

function stamp(icon: PixelBuffer, cx: number, cy: number, scale = 1, muted = false) {
  for (let y = 0; y < icon.h; y++) for (let x = 0; x < icon.w; x++) {
    const { color, alpha } = icon.get(x, y);
    if (!alpha) continue;
    const fill = muted ? Math.round(luminance(color)) * 0x010101 : color;
    sheet.fillRect(cx + (x - icon.w / 2) * scale, cy + (y - icon.h / 2) * scale, scale, scale, fill);
  }
}

sheet.fillRect(0, 0, sheet.w, sheet.h, 0x0e1925);
label('NRL SIM', 28, 30, mint, 4);
label(gear ? 'Kit bag' : 'Skills and equipment', gutter, 30, paper, 4);
label('Original 48 px    Compact 16 px', sheet.w - 396, 33, mint, 3);

for (const [top, background, text, rule] of [[80, navy, paper, 0x344258], [80 + section, paper, navy, 0xded8cb]]) {
  sheet.fillRect(0, top, sheet.w, section, background);
  label('Actual size', 28, top + 71, text);
  label('Greyscale', 28, top + 129, text);
  label('48 px at 2x', 28, top + 218, text);
  label('16 px at 6x', 28, top + 321, text);
  for (const dy of [42, 166, 276]) sheet.line(24, top + dy, sheet.w - 24, top + dy, rule);

  icons.forEach(({ name, large, small }, i) => {
    const cx = gutter + i * column + column / 2;
    sheet.line(cx - column / 2, top + 16, cx - column / 2, top + section - 16, rule);
    label(name, cx - textWidth(name), top + 19, text);
    for (const muted of [false, true]) {
      const cy = top + (muted ? 134 : 76);
      stamp(large, cx - 16, cy, 1, muted);
      stamp(small, cx + 28, cy, 1, muted);
    }
    stamp(large, cx, top + 223, 2);
    stamp(small, cx, top + 326, 6);
  });
}

const output = process.argv[2];
if (!output) throw new Error('Pass the path to an output PNG.');
writeFileSync(output, encodePng(sheet.w, sheet.h, sheet.data));
console.log(`Wrote ${output} (${sheet.w}x${sheet.h})`);
