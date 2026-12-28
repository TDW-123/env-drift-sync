export interface EnvSource {
  readonly name: string;
  readonly description: string;
  match(filename: string): boolean;
  extract(content: string): Map<string, string>;
}

export interface KeyFingerprint {
  readonly key: string;
  readonly present: boolean;
  readonly sha256: string | null;
  readonly isReference: boolean;
}
