import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { lstat, readFile, readdir } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';

export const adapterPath = (candidate) => resolve(candidate, 'src', 'adapter.mjs');

export async function candidateDigest(candidate) {
  const adapter = adapterPath(candidate);
  const directory = dirname(adapter);
  if (!(await lstat(directory)).isDirectory() || !(await lstat(adapter)).isFile()) {
    throw new Error('Candidate must contain a regular src directory and src/adapter.mjs.');
  }
  const hash = createHash('sha256');
  async function walk(path, prefix = '') {
    const entries = await readdir(path, { withFileTypes: true });
    for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name, 'en'))) {
      const name = prefix + entry.name;
      const child = resolve(path, entry.name);
      if (entry.isDirectory()) await walk(child, name + '/');
      else {
        if (!entry.isFile()) throw new Error(`Non-regular candidate source: ${name}`);
        hash.update(name + '\0').update(await readFile(child)).update('\0');
      }
    }
  }
  await walk(directory);
  return hash.digest('hex');
}

export async function candidateRequest(adapter, request, options) {
  const { actual } = await candidateExchange(adapter, request, options);
  return actual;
}

export function candidateExchange(adapter, request, { timeoutMs = 3000, maxBytes = 2_000_000, seed = 1729 } = {}) {
  return new Promise((resolveResult, reject) => {
    const child = spawn(process.execPath, ['--permission', `--allow-fs-read=${dirname(resolve(adapter))}`, resolve(adapter)], {
      cwd: dirname(resolve(adapter)), windowsHide: true,
      env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, TEMP: process.env.TEMP, TMP: process.env.TMP, TZ: 'UTC', LANG: 'C', ASRAI_SEED: String(seed) },
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    const stdout = [];
    let errors = '', bytes = 0, settled = false;
    const finish = (error, value) => {
      if (settled) return;
      settled = true; clearTimeout(timer);
      if (error) { child.kill('SIGKILL'); reject(error); } else resolveResult(value);
    };
    const timer = setTimeout(() => finish(new Error('candidate timeout')), timeoutMs);
    for (const [stream, isError] of [[child.stdout, false], [child.stderr, true]]) stream.on('data', chunk => {
      bytes += chunk.length;
      if (bytes > maxBytes) return finish(new Error('candidate output limit exceeded'));
      if (isError) errors += chunk; else stdout.push(chunk);
    });
    child.on('error', error => finish(error));
    child.stdin.on('error', error => finish(error));
    child.on('close', code => {
      if (code !== 0) return finish(new Error(`candidate exited ${code}: ${errors.slice(0, 500)}`));
      const output = Buffer.concat(stdout);
      try { finish(null, { actual: JSON.parse(output.toString('utf8')), output }); }
      catch { finish(new Error('candidate returned invalid JSON')); }
    });
    child.stdin.end(JSON.stringify(request));
  });
}
