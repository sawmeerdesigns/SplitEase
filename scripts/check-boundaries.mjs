// Proves the import-boundary rules in eslint.config.js still fire (and still allow what they should).
// Each probe in scripts/boundary-probes.tsv is linted as if it were a file at the given path.
// Only the import-rule messages count, so an unused variable in a snippet can't pass or fail a probe.
// Run: npm run lint:boundaries (also part of npm run lint).
import { readFileSync } from 'node:fs';
import { ESLint } from 'eslint';

const RULES = new Set(['import/no-restricted-paths', 'no-restricted-imports', 'no-restricted-syntax']);
const probes = readFileSync(new URL('./boundary-probes.tsv', import.meta.url), 'utf8')
  .split('\n')
  .filter((l) => l.trim() && !l.startsWith('#'))
  .map((l) => {
    const [expect, file, code] = l.split('\t');
    if (!['error', 'ok'].includes(expect) || !file || !code) throw new Error(`Bad probe line: ${l}`);
    return { expect, file, code };
  });

const eslint = new ESLint();
let failed = 0;
for (const p of probes) {
  const [result] = await eslint.lintText(p.code, { filePath: p.file });
  const hits = result.messages.filter((m) => m.fatal || RULES.has(m.ruleId));
  const got = hits.length ? 'error' : 'ok';
  if (got !== p.expect) {
    failed++;
    console.log(`FAIL  expected ${p.expect}, got ${got}  ${p.file}  ${p.code}`);
    for (const m of hits) console.log(`      ${m.ruleId ?? 'fatal'}: ${m.message}`);
  }
}
console.log(`${probes.length - failed}/${probes.length} boundary probes behave as expected.`);
if (failed) process.exit(1);
