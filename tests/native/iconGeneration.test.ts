import { expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { crc32, deflateSync, inflateSync } from 'node:zlib';
import { decodePng, encodePng } from '../../scripts/lib/png.mjs';

const FIRST_CHUNK = 33; // signature + IHDR

function pngChunk(kind: string, data: Buffer): Buffer {
  const chunk = Buffer.alloc(data.length + 12);
  chunk.writeUInt32BE(data.length);
  chunk.write(kind, 4);
  data.copy(chunk, 8);
  chunk.writeUInt32BE(crc32(chunk.subarray(4, -4)), chunk.length - 4);
  return chunk;
}

/** Re-encode the generator's single IDAT chunk at a different compression level. */
function recompress(png: Buffer): Buffer {
  const end = FIRST_CHUNK + 12 + png.readUInt32BE(FIRST_CHUNK);
  const raw = inflateSync(png.subarray(FIRST_CHUNK + 8, end - 4));
  const data = deflateSync(raw, { level: 0 });
  const midpoint = Math.floor(data.length / 2);
  return Buffer.concat([
    png.subarray(0, FIRST_CHUNK),
    pngChunk('PLTE', Buffer.from([0, 0, 0])),
    pngChunk('IDAT', data.subarray(0, midpoint)),
    pngChunk('IDAT', data.subarray(midpoint)),
    png.subarray(end),
  ]);
}

it.each([
  ['a palette with an incomplete colour entry', (png: Buffer) => Buffer.concat([
    png.subarray(0, FIRST_CHUNK), pngChunk('PLTE', Buffer.from([0])), png.subarray(FIRST_CHUNK),
  ])],
  ['image data chunks separated by a text chunk', (png: Buffer) => {
    const end = FIRST_CHUNK + 12 + png.readUInt32BE(FIRST_CHUNK);
    const data = png.subarray(FIRST_CHUNK + 8, end - 4);
    return Buffer.concat([
      png.subarray(0, FIRST_CHUNK),
      pngChunk('IDAT', data.subarray(0, 2)),
      pngChunk('tEXt', Buffer.from('Author\0a')),
      pngChunk('IDAT', data.subarray(2)),
      png.subarray(end),
    ]);
  }],
])('rejects PNGs with %s even when the CRCs and pixels match', (_description, corrupt) => {
  const png = encodePng(1, 1, Uint8Array.of(1, 2, 3, 255));
  expect(() => decodePng(corrupt(png))).toThrow();
});

it('preserves equivalent icon PNGs and regenerates invalid, missing and changed output', () => {
  // The binary moved between vite-node releases. Use the installed package's CLI entry.
  const runner = resolve('node_modules/vite-node');
  const manifest = JSON.parse(readFileSync(join(runner, 'package.json'), 'utf8'));
  const viteNode = resolve(runner, manifest.bin['vite-node']);
  const workspace = mkdtempSync(join(tmpdir(), 'nrl-icon-generation-'));
  const generate = (...args: string[]) => execFileSync(
    process.execPath, [viteNode, 'scripts/gen-icons.mjs', '--', ...args], { cwd: workspace, encoding: 'utf8' },
  );
  const android = 'android/app/src/main/res';
  const ios = 'ios/App/App/Assets.xcassets';
  const launcher = join(workspace, android, 'mipmap-mdpi', 'ic_launcher.png');
  const wrongSizeLauncher = join(workspace, android, 'mipmap-hdpi', 'ic_launcher.png');
  const iosIcon = join(workspace, ios, 'AppIcon.appiconset', 'AppIcon-512@2x.png');
  const changedSplash = join(workspace, ios, 'Splash.imageset', 'splash@1x.png');
  const damagedSplash = join(workspace, ios, 'Splash.imageset', 'splash@2x.png');
  const missingSplash = join(workspace, ios, 'Splash.imageset', 'splash@3x.png');

  try {
    for (const file of ['scripts/gen-icons.mjs', 'scripts/lib/png.mjs', 'src/brand.ts', 'src/ui/tokens.ts', 'src/art/appIcon.ts', 'src/art/appIcon.png']) {
      mkdirSync(dirname(join(workspace, file)), { recursive: true });
      copyFileSync(file, join(workspace, file));
    }
    for (const density of ['mipmap-mdpi', 'mipmap-hdpi', 'mipmap-xhdpi', 'mipmap-xxhdpi', 'mipmap-xxxhdpi', 'values']) {
      mkdirSync(join(workspace, android, density), { recursive: true });
    }
    for (const dir of ['AppIcon.appiconset', 'Splash.imageset']) {
      mkdirSync(join(workspace, ios, dir), { recursive: true });
    }
    generate();

    const previous = new Map(
      [launcher, wrongSizeLauncher, iosIcon, changedSplash, damagedSplash, missingSplash].map(path => [path, readFileSync(path)]),
    );
    const alternate = recompress(previous.get(launcher)!);
    expect(alternate.equals(previous.get(launcher)!)).toBe(false);
    expect(decodePng(alternate)).toEqual(decodePng(previous.get(launcher)!));
    const app = decodePng(previous.get(iosIcon)!);
    const wrongFormat = encodePng(app.width, app.height, app.rgba);
    expect(Buffer.compare(decodePng(wrongFormat).rgba, app.rgba)).toBe(0);
    const splash = decodePng(previous.get(changedSplash)!);
    splash.rgba[3] ^= 1;
    const changed = encodePng(splash.width, splash.height, splash.rgba);
    const damaged = Buffer.from(previous.get(damagedSplash)!);
    damaged[damaged.length - 1] ^= 1; // Invalid IEND CRC, with identical pixel data.
    const replacements = new Map([
      [launcher, alternate],
      [wrongSizeLauncher, previous.get(launcher)!],
      [iosIcon, wrongFormat],
      [changedSplash, changed],
      [damagedSplash, damaged],
    ]);
    for (const [file, bytes] of replacements) writeFileSync(file, bytes);
    rmSync(missingSplash);
    utimesSync(launcher, 1, 1);

    expect(generate('--dry-run')).toContain('would write');
    for (const [file, bytes] of replacements) expect(readFileSync(file).equals(bytes), file).toBe(true);
    expect(existsSync(missingSplash)).toBe(false);

    generate();
    expect(readFileSync(launcher).equals(alternate)).toBe(true);
    expect(statSync(launcher).mtimeMs).toBe(1000);
    for (const file of [wrongSizeLauncher, iosIcon, changedSplash, damagedSplash, missingSplash]) {
      expect(readFileSync(file).equals(previous.get(file)!), file).toBe(true);
    }
  } finally {
    rmSync(workspace, { recursive: true, force: true });
  }
}, 120_000);
