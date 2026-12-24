import { describe, it, expect } from 'vitest';

// samwise's guard: a screen's Cards / List (or Pitch) choice is saved through src/ui/layoutPref.ts
// only. Build and Recruit had each grown their own layout type, their own localStorage
// read and write, and their own switch handler; Squad (#1143) then wrote a third read and write.
// A `localStorage.getItem/setItem` on a view key anywhere else in src/**/*.ts fails CI. Comments are fine. tests/ and docs/ are not scanned.

const OWNER = 'src/ui/layoutPref.ts';

// The files as text through Vite's ?raw glob (the tsconfig has no Node types).
const SOURCES: [string, string][] = Object.entries(
  import.meta.glob('../src/**/*.ts', { query: '?raw', import: 'default', eager: true }),
).map(([p, text]) => [p.replace(/^\.\.\//, ''), text as string]);

/** The source with its block comments and `//` line comments (not `://` in URLs) blanked. */
function stripComments(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:\\])\/\/.*$/gm, '$1');
}

// localStorage.getItem / setItem whose key is a *_VIEW_KEY constant or a literal with "view" in it.
const VIEW_STORAGE = /localStorage\s*\.\s*(?:get|set)Item\(\s*(?:[A-Z][A-Z0-9_]*VIEW[A-Z0-9_]*|(['"`])[^'"`]*view[^'"`]*\1)/i;

/** Each line (1-based) where a layout preference is hand-rolled outside a comment. */
function handRolled(src: string): { line: number; text: string }[] {
  const out: { line: number; text: string }[] = [];
  stripComments(src).split('\n').forEach((text, i) => {
    if (VIEW_STORAGE.test(text)) out.push({ line: i + 1, text: text.trim() });
  });
  return out;
}

describe('the layout preference guard', () => {
  it('finds no hand-rolled Cards / List persistence outside src/ui/layoutPref.ts', () => {
    const files = SOURCES.filter(([p]) => p !== OWNER);
    expect(files.length).toBeGreaterThan(100);
    expect(files.map(([p]) => p)).toEqual(expect.arrayContaining(['src/ui/screens/build.ts', 'src/ui/screens/recruit.ts', 'src/ui/screens/squad.ts']));
    const hits = files.flatMap(([p, text]) => handRolled(text).map((h) => `${p}:${h.line}: ${h.text}`));
    expect(hits, "save the layout with layoutPref() and switch it with cardsListSwitch() from src/ui/layoutPref.ts instead of reading and writing localStorage in a screen").toEqual([]);
  });

  it('src/ui/layoutPref.ts is where the persistence is', () => {
    const owner = SOURCES.find(([p]) => p === OWNER);
    expect(owner).toBeDefined();
    expect(stripComments(owner![1])).toContain('localStorage');
  });

  it('catches each way the old screens wrote it', () => {
    expect(handRolled("  try { return localStorage.getItem(BUILD_VIEW_KEY) === 'list' ? 'list' : 'cards'; }")).toHaveLength(1);
    expect(handRolled('    try { localStorage.setItem(RECRUIT_VIEW_KEY, layout); }')).toHaveLength(1);
    expect(handRolled("    try { localStorage.setItem(SQUAD_VIEW_KEY, id); } catch { /* Storage may be unavailable. */ }")).toHaveLength(1);
    expect(handRolled("const v = localStorage.getItem('hoops-sim.sponsorsView');")).toHaveLength(1);
    expect(handRolled("a\nb\nlocalStorage.setItem(MISSIONS_VIEW_KEY, id);")).toEqual([{ line: 3, text: 'localStorage.setItem(MISSIONS_VIEW_KEY, id);' }]);
  });

  it('lets comments, other storage and the shared helper through', () => {
    expect(handRolled('// localStorage.getItem(BUILD_VIEW_KEY)')).toEqual([]);
    expect(handRolled("const t = localStorage.getItem(LOG_MODE_KEY);")).toEqual([]);
    expect(handRolled("localStorage.setItem(slotKey(1), raw);")).toEqual([]);
    expect(handRolled("const buildLayoutPref = layoutPref<CardsList>(BUILD_VIEW_KEY, ['cards', 'list'], 'cards');")).toEqual([]);
    expect(handRolled("export const BUILD_VIEW_KEY = 'hoops-sim.buildView';")).toEqual([]);
  });
});
