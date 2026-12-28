import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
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

test('compares native Terraform variables against dotenv without leaking values', async () => {
  const { terraformTfvarsSource } = await import('../dist/index.mjs');
  const secret = 'synthetic#secret//with=characters';
  const report = compareSources([
    { name: '.env', content: `APP_PORT=3000\nAPI_TOKEN=${secret}\nFEATURE=true\nONLY_LOCAL=1\n` },
    { name: 'infra/prod.auto.tfvars', content: `
      # comment
      APP_PORT = 3000 // inline comment
      API_TOKEN = "${secret}" # not part of value
      FEATURE = true
      /* comment with another = assignment */
      REGION = "us-east-1"
      NETWORK = {
        nested_key = "never-reported"
        subnets = ["one", "two"]
      }
    ` },
  ]);
  const statuses = Object.fromEntries(report.entries.map(e => [e.key, e.status]));
  assert.deepEqual(statuses, {
    API_TOKEN: 'match', APP_PORT: 'match', FEATURE: 'match',
    NETWORK: 'extra', ONLY_LOCAL: 'missing', REGION: 'extra',
  });
  assert.ok(!JSON.stringify(report).includes(secret));
  assert.ok(!JSON.stringify(report).includes('never-reported'));
  assert.equal(terraformTfvarsSource.match('my.tfvars'), true);
  assert.equal(terraformTfvarsSource.match('main.tf'), false);
  assert.equal(terraformTfvarsSource.match('my.tfvars.json'), false);
});

test('decodes quoted escapes, handles multiline literals and does not invent nested keys', async () => {
  const { terraformTfvarsSource } = await import('../dist/index.mjs');
  const variables = terraformTfvarsSource.extract([
    String.raw`ESCAPED = "quote: \" and unicode: \u0041 \U0001F642"`,
    'SCRIPT = <<-EOF',
    '    # this is data',
    '      nested = value',
    '    EOF',
    'VALUES = [',
    '  { fake = "}" },',
    '  /* ] */ "value",',
    ']',
    'THRESHOLD = -1.5e2',
    'MARKERS = "$${literal} %%{literal}"',
  ].join('\r\n'));
  assert.deepEqual([...variables.keys()], ['ESCAPED', 'SCRIPT', 'VALUES', 'THRESHOLD', 'MARKERS']);
  assert.equal(variables.get('ESCAPED'), 'quote: " and unicode: A 🙂');
  assert.equal(variables.get('SCRIPT'), '# this is data\n  nested = value\n');
  assert.equal(variables.get('THRESHOLD'), '-1.5e2');
  assert.equal(variables.get('MARKERS'), '${literal} %{literal}');
});

test('recognizes Terraform JSON variables and preserves fallback for other source names', () => {
  const cjs = require('../dist/index.cjs');
  const secret = 'synthetic_json_value_981';
  const env = { name: '.env', content: `API_TOKEN=${secret}\nLIMIT=3\n` };
  for (const name of ['prod.tfvars.json', '.env.tfvars.json']) {
    const report = cjs.compareSources([
      env, { name, content: JSON.stringify({ API_TOKEN: secret, LIMIT: 3 }) },
    ]);
    assert.equal(report.ok, true);
    assert.ok(!JSON.stringify(report).includes(secret));
  }
  assert.equal(cjs.compareSources([env, { name: 'vars.txt', content: env.content }]).ok, true);
  assert.equal(cjs.compareSources([env, {
    name: '.env.tfvars', content: `API_TOKEN = "${secret}"\nLIMIT = 3\n`,
  }]).ok, true);
});

test('rejects unsupported or incomplete input without plaintext in parser errors', async () => {
  const { terraformTfvarsSource, terraformTfvarsJsonSource } = await import('../dist/index.mjs');
  const secret = 'synthetic_parser_secret_531';
  for (const input of [
    `TOKEN = "${secret}`, `TOKEN = "${secret}" + 1`, `TOKEN = [ "${secret}"`,
    `TOKEN = <<EOF\n${secret}`, `TOKEN = "${secret}\n`,
    `TOKEN = "${secret}"\nTOKEN = "duplicate"`, `TOKEN = "${secret}\${var.foo}"`,
    `/* ${secret}`,
  ]) {
    assert.throws(() => terraformTfvarsSource.extract(input), (err) =>
      err instanceof Error && err.message === 'Unsupported or malformed Terraform .tfvars input.');
  }
  for (const bad of [`{"TOKEN":"${secret}`, '[]', 'null', '42']) {
    assert.throws(() => terraformTfvarsJsonSource.extract(bad), (err) =>
      err instanceof Error && err.message === 'Unsupported or malformed Terraform .tfvars input.');
  }
});

test('CLI reports Terraform drift and malformed input without printing secret values', t => {
  const dir = mkdtempSync(join(tmpdir(), 'env-drift-tfvars-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const env = join(dir, '.env');
  const tfvars = join(dir, 'prod.tfvars');
  const alpha = 'synthetic-cli-alpha-385';
  const beta = 'synthetic-cli-beta-492';
  writeFileSync(env, `TOKEN=${alpha}\n`);
  writeFileSync(tfvars, `TOKEN = "${beta}"\n`);
  const run = (...args) => spawnSync(process.execPath, ['dist/cli.mjs', env, tfvars, ...args], { encoding: 'utf8' });
  for (const args of [[], ['--json']]) {
    const result = run(...args);
    assert.equal(result.status, 1);
    assert.ok(!result.stdout.includes(alpha) && !result.stdout.includes(beta));
    assert.ok(!result.stderr.includes(alpha) && !result.stderr.includes(beta));
    if (args.length) assert.equal(JSON.parse(result.stdout).entries[0].status, 'drifted');
    else assert.match(result.stdout, /DRIFTED/);
  }
  writeFileSync(tfvars, `TOKEN = "${alpha}"\n`);
  assert.equal(run('--json').status, 0);
  writeFileSync(tfvars, `TOKEN = "${alpha}`);
  const malformed = run('--json');
  assert.equal(malformed.status, 1);
  assert.match(malformed.stderr, /Unsupported or malformed Terraform/);
  assert.ok(!(malformed.stdout + malformed.stderr).includes(alpha));
});
