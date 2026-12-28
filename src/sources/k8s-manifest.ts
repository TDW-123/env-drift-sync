import type { EnvSource } from './types.js';

export const k8sManifestSource: EnvSource = {
  name: 'k8s-manifest',
  description: 'Extracts env entries from Kubernetes Deployment/Pod YAML manifests.',
  match: (filename) => /(?:k8s|deploy|deployment|manifest).*\.ya?ml$/i.test(filename),
  extract(content) {
    const out = new Map<string, string>();
    let currentName: string | null = null;
    for (const raw of content.replace(/\r\n/g, '\n').split('\n')) {
      const trimmed = raw.trim();
      const nameMatch = /^(?:-\s+)?name\s*:\s*([A-Z_][A-Z0-9_]*)$/.exec(trimmed);
      if (nameMatch?.[1]) {
        currentName = nameMatch[1];
        if (!out.has(currentName)) out.set(currentName, '');
        continue;
      }
      if (currentName && trimmed.startsWith('value:')) {
        out.set(currentName, trimmed.slice(6).trim().replace(/^["']|["']$/g, ''));
        currentName = null;
      } else if (currentName && trimmed.startsWith('valueFrom:')) {
        out.set(currentName, '${SECRET_REF}');
        currentName = null;
      }
    }
    return out;
  },
};
