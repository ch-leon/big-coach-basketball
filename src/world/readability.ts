// src/world/readability.ts — small Phaser-free helpers for names on screen.

/** "Jarrah Kavanagh" → "Kavanagh"; a single word is kept as is. */
export function surname(full: string): string {
  const parts = full.trim().split(/\s+/).filter(Boolean);
  return parts[parts.length - 1] ?? '';
}
