import { posix } from 'node:path';

const imports = /(?:\bfrom\s*|\bimport\s*(?:\(\s*)?|\brequire\s*\(\s*)['"`]([^'"`]+)['"`]/g;

export function dependencyErrors(path, source) {
  const layer = path.split('/')[0];
  const permitted = {
    src: ['src'],
    evaluation: ['evaluation', 'reference/browser.mjs'],
    factory: ['factory', 'evaluation'],
    reference: ['reference', 'evaluation/lib'],
  }[layer];
  if (!permitted) return [];

  const errors = [];
  for (const [, name] of source.matchAll(imports)) {
    if (name.startsWith('node:') || (layer === 'reference' && name === 'playwright')) continue;
    // This import runs inside the isolated reference browser.
    if (path === 'reference/browser.mjs' && name === '/mermaid.esm.min.mjs') continue;
    const target = name.startsWith('.') ? posix.normalize(posix.join(posix.dirname(path), name)) : '';
    if (!permitted.some((entry) => target === entry || target.startsWith(entry + '/'))) {
      errors.push(`Disallowed dependency: ${path} imports ${name}`);
    }
  }
  return errors;
}
