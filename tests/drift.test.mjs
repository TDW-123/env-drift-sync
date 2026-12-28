import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { compareSources } from '../dist/index.mjs';

const require = createRequire(import.meta.url);

test('detects missing, extra, and drifted env keys via SHA-256 without leaking values', () => {
  const secretA = ['fake', '_secret_alpha_', '1234'].join('');
  const secretB = ['fake', '_secret_beta_', '5678'].join('');
  const report = compareSources([
    { name: '.env', content: `APP_PORT=3000\nAPI_TOKEN=${secretA}\nONLY_LOCAL=1\n` },
    { name: 'docker-compose.yml', content: `services:\n  api:\n    environment:\n      - APP_PORT=3000\n      - API_TOKEN=${secretB}\n      - ONLY_DOCKER=yes\n` },
    { name: '.github/workflows/ci.yml', content: 'jobs:\n  test:\n    env:\n      APP_PORT: 3000\n      API_TOKEN: ${{ secrets.API_TOKEN }}\n' },
  ]);

  assert.equal(report.ok, false);
  const json = JSON.stringify(report);
  assert.ok(!json.includes(secretA));
  assert.ok(!json.includes(secretB));
  assert.equal(report.entries.find((e) => e.key === 'APP_PORT').status, 'match');
  assert.equal(report.entries.find((e) => e.key === 'API_TOKEN').status, 'drifted');
  assert.equal(report.entries.find((e) => e.key === 'ONLY_LOCAL').status, 'missing');
  assert.equal(report.entries.find((e) => e.key === 'ONLY_DOCKER').status, 'extra');

  const cjs = require('../dist/index.cjs');
  const k8s = cjs.compareSources([
    { name: '.env', content: 'DB_HOST=db.internal\n' },
    { name: 'deployment.yaml', content: 'env:\n  - name: DB_HOST\n    value: db.internal\n' },
  ]);
  assert.equal(k8s.ok, true);
});

test('CLI keys-only compares key presence and normal mode still detects value drift', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'env-drift-keys-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const first = join(dir, '.env.first');
  const second = join(dir, '.env.second');
  const run = (...args) => spawnSync(process.execPath, ['dist/cli.mjs', first, second, '--json', ...args], {
    encoding: 'utf8',
  });

  writeFileSync(first, 'COLOR=blue\nSHAPE=round\n');
  writeFileSync(second, 'COLOR=green\nSHAPE=round\n');
  const keysOnly = run('--keys-only');
  assert.equal(keysOnly.status, 0, keysOnly.stderr);
  const equalReport = JSON.parse(keysOnly.stdout);
  assert.equal(equalReport.ok, true);
  assert.equal(equalReport.driftedCount, 0);
  assert.equal(equalReport.entries.find((entry) => entry.key === 'COLOR').status, 'match');
  assert.doesNotMatch(keysOnly.stdout, /sha256:|blue|green/);

  const normal = run();
  assert.equal(normal.status, 1, normal.stderr);
  const normalReport = JSON.parse(normal.stdout);
  assert.equal(normalReport.ok, false);
  assert.equal(normalReport.entries.find((entry) => entry.key === 'COLOR').status, 'drifted');
  assert.match(normal.stdout, /sha256:/);
  assert.doesNotMatch(normal.stdout, /blue|green/);

  writeFileSync(second, 'COLOR=green\n');
  const missing = run('--keys-only');
  assert.equal(missing.status, 1, missing.stderr);
  const missingReport = JSON.parse(missing.stdout);
  assert.equal(missingReport.ok, false);
  assert.equal(missingReport.missingCount, 1);
  assert.equal(missingReport.entries.find((entry) => entry.key === 'SHAPE').status, 'missing');
  assert.equal(missingReport.driftedCount, 0);
  assert.doesNotMatch(missing.stdout, /sha256:|blue|green|round/);
});
