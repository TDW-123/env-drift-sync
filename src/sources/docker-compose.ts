import type { EnvSource } from './types.js';

export const dockerComposeSource: EnvSource = {
  name: 'docker-compose',
  description: 'Extracts environment keys and values from docker-compose / compose YAML files.',
  match: (filename) => /compose.*\.ya?ml$/i.test(filename),
  extract(content) {
    const out = new Map<string, string>();
    let envIndent: number | null = null;
    for (const raw of content.replace(/\r\n/g, '\n').split('\n')) {
      if (!raw.trim() || raw.trim().startsWith('#')) continue;
      const indent = raw.search(/\S/);
      const trimmed = raw.trim();
      if (trimmed === 'environment:') { envIndent = indent; continue; }
      if (envIndent !== null && indent <= envIndent) { envIndent = null; }
      if (envIndent === null) continue;
      const listMatch = /^-\s*([A-Za-z_][A-Za-z0-9_]*)(?:=(.*))?$/.exec(trimmed);
      if (listMatch?.[1]) {
        out.set(listMatch[1], (listMatch[2] ?? '').trim().replace(/^["']|["']$/g, ''));
        continue;
      }
      const mapMatch = /^([A-Za-z_][A-Za-z0-9_]*)\s*:\s*(.*)$/.exec(trimmed);
      if (mapMatch?.[1]) {
        out.set(mapMatch[1], (mapMatch[2] ?? '').trim().replace(/^["']|["']$/g, ''));
      }
    }
    return out;
  },
};
