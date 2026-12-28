import { readFileSync } from 'node:fs';
import { compareSources } from './index.js';

const argv = process.argv.slice(2);
if (argv.includes('--help') || argv.includes('-h')) {
  console.log('env-drift-sync v1.0.0\nUsage: env-drift-sync <fileA> <fileB> [fileC...] [--json] [--keys-only]\n--keys-only compares key presence without hashing values.');
  process.exit(0);
}
if (argv.includes('--version') || argv.includes('-v')) { console.log('1.0.0'); process.exit(0); }
const files = argv.filter((a) => !a.startsWith('--'));
if (files.length < 2) { console.error('Provide at least two files to compare.'); process.exit(1); }
const report = compareSources(files.map((f) => ({ name: f, content: readFileSync(f, 'utf8') })), undefined, { keysOnly: argv.includes('--keys-only') });
if (argv.includes('--json')) {
  console.log(JSON.stringify(report, null, 2));
} else {
  for (const e of report.entries) {
    const tag = e.status === 'match' || e.status === 'reference' ? 'OK' : e.status.toUpperCase();
    console.log(`[${tag.padEnd(7)}] ${e.key}  ${Object.entries(e.hashes).map(([k, v]) => `${k}=${v ?? 'MISSING'}`).join(' | ')}`);
  }
  console.log(`\nSummary: ${report.totalKeys} keys · ${report.missingCount} missing · ${report.extraCount} extra · ${report.driftedCount} drifted`);
}
if (!report.ok) process.exit(1);
