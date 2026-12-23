import { visibleLines } from './website-impact.mjs';

const prefix = 'https://raw.githubusercontent.com/Rfaering/Asrai/';
const embed = /^!\[[^\]\r\n]+\]\((https:\/\/[^()\s]+)\)$/;

// Only the standalone, visible explorer embeds produced by capture are eligible.
export function checkLinks(body, head, evidence) {
  const links = new Map(evidence.map(({ path }) => [path, []]));
  for (const line of visibleLines(body)) {
    const url = embed.exec(line)?.[1];
    if (!url?.startsWith(prefix)) continue;
    const target = url.slice(prefix.length);
    const slash = target.indexOf('/');
    links.get(target.slice(slash + 1))?.push({ line, url, revision: target.slice(0, slash) });
  }
  const failures = [];
  for (const [path, matches] of links) {
    if (matches.length === 1 && matches[0].revision === head) continue;
    const revision = matches[0]?.revision;
    const reason = matches.length > 1 ? 'duplicate embeds' :
      /^[a-f0-9]{40}$/.test(revision) ? 'stale ' + revision : 'missing or malformed embed';
    failures.push(path + ' (' + reason + ')');
  }
  if (failures.length) {
    throw new Error('Embed a committed explorer screenshot at the PR head ' + head + ' for each path:\n' +
      failures.join('\n') + '\nRecheck the current base and head. See docs/github-workflow.md#refresh-screenshot-links ' +
      'for reviewed refresh or recapture.');
  }
  return [...links.values()].map(([match]) => match);
}

export function replaceLinks(body, reviewed, head, evidence) {
  const matches = checkLinks(body, reviewed, evidence);
  for (const { line, url } of matches) {
    // Refuse ambiguous copies, including those in comments or fenced examples.
    if (body.indexOf(line) !== body.lastIndexOf(line)) throw new Error('Ambiguous screenshot embed.');
    body = body.replace(line, () => line.replace(url, url.replace(reviewed, head)));
  }
  checkLinks(body, head, evidence);
  return body;
}
