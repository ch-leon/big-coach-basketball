import { buildKit, type Kit } from '../../../art/match/kit';

export interface StudyStrip {
  name: string;
  kit: Kit;
  shorts: number;
  piping: number;
}

const pearl = 0xf6f5fd;
const ivory = 0xfff4da;
const strip = (
  name: string,
  jersey: number,
  trim: number,
  pattern: Kit['pattern'],
  shorts: number,
  piping = pearl,
): StudyStrip => ({ name, kit: buildKit(jersey, trim, pattern), shorts, piping });

export const STUDY_STRIPS: readonly StudyStrip[] = [
  strip('Harbour', 0x263f73, 0xe43146, 'v', pearl),
  strip('Valley', 0x802747, 0xffbb40, 'hoops', 0x632440, ivory),
  strip('Coast', 0x028975, 0xf24d48, 'hoops', pearl),
  strip('Midnight', 0x2a2942, 0xf46199, 'sleeves', 0x353554, 0x7de4c6),
  strip('Royals', 0x7443b5, 0xf5bc51, 'stripes', 0x492674, ivory),
  strip('Goldfields', 0x1768bb, 0xffc52e, 'v', 0x24509b, ivory),
  strip('Snowline', 0xeeeef7, 0xd62339, 'v', 0xf3f2fb, 0x782843),
  strip('Ranges', 0x8cc94b, 0x204a7f, 'plain', pearl),
];
