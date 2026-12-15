// Guards the desktop port: fracX tokens only, and no desktop code reachable from native builds.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const SRC = join(import.meta.dirname, '..');
const DESKTOP = import.meta.dirname;
const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((d) =>
    d.isDirectory() ? files(join(dir, d.name)) : /\.tsx?$/.test(d.name) ? [join(dir, d.name)] : []);

// The colours in tailwind.config.js (the dark palette in src/shared/theme.ts).
const TOKENS = new Set(['#447acb', '#5384d0', '#68b889', '#e47a73', '#faf9f7', '#aaa195', '#514b44', '#121110', '#1e1b19', '#35312d', '#1b2433', '#10281c', '#381512']);
const BANNED: [string, RegExp][] = [
  ['BoardUI class vocabulary', /\b(text-text-|bg-background-|border-border-|foreground-|accent-|status-|shadow-|rounded-2lg|text-(body|caption|title|headline|display)-)/],
  ['default Tailwind hue', /\b(bg|text|border|from|to|via|ring|fill|stroke)-(slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d|\b(bg|text|border|from|to|via|ring|fill|stroke)-(black|white)\b/],
  ['BoardUI CSS variable', /var\(--color-/],
  ['responsive prefix (gate on useDesktop instead)', /\b(sm|md|lg|xl|2xl):/],
];

test('desktop components use fracX tokens only', () => {
  for (const f of files(DESKTOP).filter((f) => !f.endsWith('.test.ts'))) {
    const src = readFileSync(f, 'utf8');
    for (const [what, re] of BANNED) assert.doesNotMatch(src, re, `${f}: ${what}`);
    for (const hex of src.match(/#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b/g) ?? []) {
      assert.ok(TOKENS.has(hex.toLowerCase()), `${f}: ${hex} is not a fracX token`);
    }
  }
});

test('desktop components carry the BoardUI attribution', () => {
  for (const f of files(DESKTOP).filter((f) => !f.endsWith('.test.ts'))) {
    assert.match(readFileSync(f, 'utf8'), /^\/\/ Adapted from BoardUI \(MIT\)/, f);
  }
});

test('only .web files import src/desktop (keeps react-aria out of iOS/Android)', () => {
  for (const f of files(SRC)) {
    if (f.startsWith(DESKTOP) || /\.web\.tsx?$/.test(f)) continue;
    assert.doesNotMatch(readFileSync(f, 'utf8'), /(from|import\()\s*['"][^'"]*\/desktop(\/|['"])/, `${f} imports desktop code`);
  }
});
