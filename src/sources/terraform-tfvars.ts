import type { EnvSource } from './types.js';

// Keep parsing failures generic: parser diagnostics must never include input
// snippets, which may contain secrets.
const invalid = (): never => { throw new Error('Unsupported or malformed Terraform .tfvars input.'); };
const decodeTemplate = (text: string): string =>
  // Escaped template markers are literal; evaluation is intentionally unsupported.
  text.replace(/\$\$\{|%%\{|[$%]\{/g, (marker) =>
    marker.length === 3 ? marker.slice(1) : invalid());

function extractHcl(content: string): Map<string, string> {
  const text = content.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  const out = new Map<string, string>();
  let pos = 0;
  const lineEnd = () => {
    const end = text.indexOf('\n', pos);
    return end < 0 ? text.length : end;
  };
  const comment = (): boolean => {
    if (text[pos] === '#' || text.startsWith('//', pos)) {
      pos = lineEnd();
      return true;
    }
    if (text.startsWith('/*', pos)) {
      const end = text.indexOf('*/', pos + 2);
      if (end < 0) invalid();
      pos = end + 2;
      return true;
    }
    return false;
  };
  const skipTrivia = () => {
    while (pos < text.length) {
      if (/\s/.test(text[pos] ?? '')) pos++;
      else if (!comment()) break;
    }
  };
  const quoted = (): string => {
    pos++; // opening quote
    let value = '';
    while (pos < text.length) {
      const ch = text[pos++];
      if (ch === '"') return decodeTemplate(value);
      if (ch === '\n') invalid();
      if (ch !== '\\') { value += ch; continue; }
      const escape = text[pos++];
      switch (escape) {
        case 'n': value += '\n'; break;
        case 'r': value += '\r'; break;
        case 't': value += '\t'; break;
        case '"': value += '"'; break;
        case '\\': value += '\\'; break;
        case 'u':
        case 'U': {
          const width = escape === 'u' ? 4 : 8;
          const digits = text.slice(pos, pos + width);
          if (digits.length !== width || !/^[a-f\d]+$/i.test(digits)) invalid();
          const point = Number.parseInt(digits, 16);
          if (point > 0x10ffff || (point >= 0xd800 && point <= 0xdfff)) invalid();
          value += String.fromCodePoint(point);
          pos += width;
          break;
        }
        default: invalid();
      }
    }
    return invalid();
  };
  const heredoc = (): string => {
    const opener = /^<<(-?)([A-Za-z_][\w-]*)[ \t]*\n/.exec(text.slice(pos));
    if (!opener) return invalid();
    const indentAllowed = opener[1] === '-';
    const marker = opener[2];
    pos += opener[0].length;
    const lines: string[] = [];
    while (pos < text.length) {
      const end = lineEnd();
      const line = text.slice(pos, end);
      pos = end;
      if ((indentAllowed ? line.trimStart() : line) === marker) {
        const indent = indentAllowed
          ? lines.reduce((min, l) => l.trim() ? Math.min(min, l.search(/\S/)) : min, Infinity)
          : 0;
        return decodeTemplate(lines.map((l) => l.slice(indent)).join('\n') + (lines.length ? '\n' : ''));
      }
      lines.push(line);
      pos++;
    }
    return invalid();
  };

  // Collect balanced lists/maps as one value; nested assignments are never
  // mistaken for top-level variables. Their spelling is fingerprinted as-is,
  // not evaluated (the adapter is not a Terraform interpreter).
  const collection = (): string => {
    const start = pos;
    const stack: string[] = [];
    while (pos < text.length) {
      const ch = text[pos];
      if (ch === '"') { quoted(); continue; }
      if (comment()) continue;
      if (text.startsWith('<<', pos)) { heredoc(); continue; }
      if (ch === '[' || ch === '{') stack.push(ch === '[' ? ']' : '}');
      else if (ch === ']' || ch === '}') {
        if (stack.pop() !== ch) invalid();
        if (!stack.length) return text.slice(start, ++pos);
      }
      pos++;
    }
    return invalid();
  };

  while (pos < text.length) {
    skipTrivia();
    if (pos === text.length) break;
    const match = /^[\p{ID_Start}_][\p{ID_Continue}-]*/u.exec(text.slice(pos));
    if (!match) return invalid();
    const key = match[0];
    pos += key.length;
    skipTrivia();
    if (text[pos++] !== '=') invalid();
    skipTrivia();

    let value: string;
    if (text[pos] === '"') value = quoted();
    else if (text.startsWith('<<', pos)) value = heredoc();
    else if (text[pos] === '[' || text[pos] === '{') value = collection();
    else {
      const scalar = /^(?:true|false|null|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/.exec(text.slice(pos));
      if (!scalar) return invalid();
      value = scalar[0];
      pos += value.length;
    }

    // Reject unsupported expressions or extra tokens rather than silently
    // reporting a partial value. Comments and blank lines remain legal.
    while (pos < text.length && text[pos] !== '\n') {
      if (/[ \t]/.test(text[pos] ?? '')) pos++;
      else if (!comment()) invalid();
    }
    if (out.has(key)) invalid();
    out.set(key, value);
  }
  return out;
}

function extractJson(content: string): Map<string, string> {
  let parsed: unknown;
  try { parsed = JSON.parse(content.replace(/^\uFEFF/, '')); } catch { return invalid(); }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return invalid();
  return new Map(Object.entries(parsed).map(([key, value]) => [
    key, typeof value === 'string' ? value : JSON.stringify(value),
  ]));
}

export const terraformTfvarsSource: EnvSource = {
  name: 'terraform-tfvars',
  description: 'Extracts top-level Terraform variable assignments from native .tfvars files.',
  match: (filename) => /\.tfvars$/i.test(filename),
  extract: extractHcl,
};

// The EnvSource contract passes only file contents to extract(), so use a
// separate registered adapter for the JSON syntax instead of guessing from
// the contents or treating invalid native HCL as JSON.
export const terraformTfvarsJsonSource: EnvSource = {
  name: 'terraform-tfvars-json',
  description: 'Extracts top-level Terraform variables from .tfvars.json files.',
  match: (filename) => /\.tfvars\.json$/i.test(filename),
  extract: extractJson,
};
