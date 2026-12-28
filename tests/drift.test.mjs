import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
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
