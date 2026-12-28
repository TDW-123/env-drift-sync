import type { EnvSource } from './types.js';

export const dotenvSource: EnvSource = {
  name: 'dotenv',
  description: 'Parses KEY=VALUE assignments from .env and .env.* files.',
  match: (filename) => !/\.tfvars(?:\.json)?$/i.test(filename) && /(?:^|[\\/])\.env(?:\..+)?$/i.test(filename),
  extract(content) {
    const out = new Map<string, string>();
    for (const raw of content.replace(/\r\n/g, '\n').split('\n')) {
      const line = raw.trim();
      if (!line || line.startsWith('#')) continue;
      const cleaned = line.replace(/^export\s+/, '');
      const eq = cleaned.indexOf('=');
      if (eq === -1) continue;
      const key = cleaned.slice(0, eq).trim();
      const val = cleaned.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
      if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) out.set(key, val);
    }
    return out;
  },
};
