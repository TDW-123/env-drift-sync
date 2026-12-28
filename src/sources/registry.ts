import { dockerComposeSource } from './docker-compose.js';
import { dotenvSource } from './dotenv.js';
import { githubActionsSource } from './github-actions.js';
import { k8sManifestSource } from './k8s-manifest.js';
import { terraformTfvarsSource, terraformTfvarsJsonSource } from './terraform-tfvars.js';
import type { EnvSource } from './types.js';

export function createDefaultSources(): EnvSource[] {
  return [dotenvSource, terraformTfvarsSource, terraformTfvarsJsonSource, dockerComposeSource, githubActionsSource, k8sManifestSource];
}

export { dockerComposeSource, dotenvSource, githubActionsSource, k8sManifestSource, terraformTfvarsSource, terraformTfvarsJsonSource };
export type { EnvSource, KeyFingerprint } from './types.js';
