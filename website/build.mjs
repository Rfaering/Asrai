import { execFileSync } from 'node:child_process';
import { copyFile, cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { staticSource } from './site/storyboard.mjs';
import { cafeSource } from './site/cafe-source.mjs';

const website = dirname(fileURLToPath(import.meta.url));
const repository = dirname(website);
const dist = join(website, 'dist');
const pin = await readFile(join(website, 'engine.json'), 'utf8');
const { commit } = JSON.parse(pin);
if (!/^[a-f0-9]{40}$/.test(commit)) throw new Error('Use a full engine commit SHA in engine.json.');

const git = (...args) => execFileSync('git', args, { cwd: repository });
try {
  git('cat-file', '-e', `${commit}^{commit}`);
} catch (cause) {
  throw new Error(`Engine commit ${commit} is missing. Fetch full Asrai history and rebuild.`, { cause });
}
const files = git('ls-tree', '-r', '-z', commit, '--', 'src/').toString('utf8').split('\0').filter(Boolean);

await rm(dist, { recursive: true, force: true });
await cp(join(website, 'site'), dist, { recursive: true });
for (const file of files) {
  const entry = /^100644 blob ([a-f0-9]{40})\tsrc\/((?:[\w-]+\/)*[\w-]+\.mjs)$/.exec(file);
  if (!entry) throw new Error(`Unexpected file in pinned engine source: ${file}`);
  const [, blob, path] = entry;
  const destination = join(dist, 'engine', path);
  await mkdir(dirname(destination), { recursive: true });
  await writeFile(destination, git('cat-file', 'blob', blob));
}

const { execute } = await import(pathToFileURL(join(dist, 'engine', 'index.mjs')));
async function buildPage(filename, source, colorScheme) {
  const diagram = await execute({ protocolVersion: 1, operation: 'render', source, colorScheme });
  if (diagram.status !== 'ok' || typeof diagram.svg !== 'string') throw new Error('Rejected static example in ' + filename);
  const page = join(dist, filename);
  const html = await readFile(page, 'utf8');
  await writeFile(page, html
    .replaceAll('@ASRAI_ENGINE_COMMIT@', commit)
    .replace('<!-- STATIC_DIAGRAM -->', () => diagram.svg));
}

await buildPage('index.html', cafeSource('dark'), 'dark');
await buildPage('animations.html', staticSource);
await writeFile(join(dist, 'engine.json'), pin);
const font = join(website, 'node_modules', '@fontsource-variable', 'bricolage-grotesque');
await copyFile(join(font, 'files', 'bricolage-grotesque-latin-wght-normal.woff2'), join(dist, 'bricolage.woff2'));
await copyFile(join(font, 'LICENSE'), join(dist, 'bricolage-LICENSE.txt'));
console.log(`Built website/dist with Asrai ${commit}`);
