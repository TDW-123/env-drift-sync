import type { EnvSource } from './types.js';

export const githubActionsSource: EnvSource = {
  name: 'github-actions',
  description: 'Extracts env keys from .github/workflows/*.yml files.',
  match: (filename) => /\.github[\\/]workflows[\\/].+\.ya?ml$/i.test(filename),
  extract(content) {
    const out = new Map<string, string>();
    let envIndent: number | null = null;
    for (const raw of content.replace(/\r\n/g, '\n').split('\n')) {
      if (!raw.trim() || raw.trim().startsWith('#')) continue;
      const indent = raw.search(/\S/);
      const trimmed = raw.trim();
      if (trimmed === 'env:') { envIndent = indent; continue; }
      if (envIndent !== null && indent <= envIndent) { envIndent = null; }
      if (envIndent === null) continue;
      const match = /^([A-Za-z_][A-Za-z0-9_]*)\s*:\s*(.*)$/.exec(trimmed);
      if (match?.[1]) out.set(match[1], (match[2] ?? '').trim().replace(/^["']|["']$/g, ''));
    }
    return out;
  },
};
