import { createHash } from 'node:crypto';
import { createDefaultSources } from './sources/registry.js';
import type { EnvSource } from './sources/types.js';

export interface DriftEntry {
  readonly key: string;
  readonly status: 'match' | 'missing' | 'extra' | 'drifted' | 'reference';
  readonly hashes: Readonly<Record<string, string | null>>;
}

export interface DriftReport {
  readonly ok: boolean;
  readonly sources: readonly string[];
  readonly totalKeys: number;
  readonly missingCount: number;
  readonly extraCount: number;
  readonly driftedCount: number;
  readonly entries: readonly DriftEntry[];
}

const REFERENCE_RE = /^\$\{?.*\}?$/;

export function fingerprintValue(value: string): string {
  return `sha256:${createHash('sha256').update(value).digest('hex').slice(0, 12)}`;
}

export function compareSources(
  inputs: readonly { readonly name: string; readonly content: string }[],
  sources: readonly EnvSource[] = createDefaultSources(),
  options: { readonly keysOnly?: boolean } = {},
): DriftReport {
  if (inputs.length < 2) throw new Error('Provide at least two configuration sources to compare.');
  const maps = inputs.map((inp) => {
    const adapter = sources.find((s) => s.match(inp.name)) ?? sources[0];
    if (!adapter) throw new Error(`No source adapter found for ${inp.name}`);
    return { name: inp.name, map: adapter.extract(inp.content) };
  });

  const baseline = maps[0];
  const allKeys = new Set<string>();
  for (const m of maps) for (const k of m.map.keys()) allKeys.add(k);

  const entries: DriftEntry[] = [];
  let missingCount = 0;
  let extraCount = 0;
  let driftedCount = 0;

  for (const key of [...allKeys].sort()) {
    const hashes: Record<string, string | null> = {};
    const concrete = new Set<string>();
    let hasRef = false;
    let missingAny = false;
    const inBaseline = baseline?.map.has(key) ?? false;

    for (const m of maps) {
      if (!m.map.has(key)) {
        hashes[m.name] = null;
        missingAny = true;
      } else if (options.keysOnly) {
        hashes[m.name] = 'present';
      } else {
        const val = m.map.get(key) ?? '';
        if (val === '' || REFERENCE_RE.test(val)) {
          hashes[m.name] = 'ref';
          hasRef = true;
        } else {
          const fp = fingerprintValue(val);
          hashes[m.name] = fp;
          concrete.add(fp);
        }
      }
    }

    let status: DriftEntry['status'];
    if (!inBaseline) { status = 'extra'; extraCount += 1; }
    else if (missingAny) { status = 'missing'; missingCount += 1; }
    else if (concrete.size > 1) { status = 'drifted'; driftedCount += 1; }
    else if (hasRef && concrete.size === 0) { status = 'reference'; }
    else { status = 'match'; }

    entries.push({ key, status, hashes });
  }

  return {
    ok: missingCount === 0 && extraCount === 0 && driftedCount === 0,
    sources: maps.map((m) => m.name),
    totalKeys: entries.length,
    missingCount,
    extraCount,
    driftedCount,
    entries,
  };
}

export { createDefaultSources, dockerComposeSource, dotenvSource, githubActionsSource, k8sManifestSource } from './sources/registry.js';
export type { EnvSource, KeyFingerprint } from './sources/types.js';
