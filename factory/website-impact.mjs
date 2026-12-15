// A single record travels from the feature issue to the PR. By PR time include
// the final link. A website delivery is identified by its origin, not a fifth decision.
const decisions = new Map([
  ['Extend a guide', ['Guide', 'Try', 'Follow-up']],
  ['Add an example', ['Story', 'Skill', 'Gap', 'Follow-up']],
  ['Already covered', ['Example', 'Reason']],
  ['Internal only', ['Reason']],
]);

export const impactPrompt = 'Choose Extend a guide, Add an example, Already covered or Internal only. ' +
  'Replace this prompt with the [website impact record](https://github.com/Rfaering/Asrai/blob/main/docs/github-workflow.md#website-impact) before handoff.';

export function httpsLink(value) {
  if (typeof value !== 'string' || !/^https:\/\/[^\s]+$/.test(value)) return false;
  try {
    const url = new URL(value);
    return Boolean(url.hostname && !url.username && !url.password);
  } catch {
    return false;
  }
}

export function visibleLines(body) {
  const lines = [];
  let fence;
  for (const line of body.replace(/<!--[\s\S]*?(?:-->|$)/g, '').split(/\r?\n/)) {
    if (fence) {
      if (line.trim().startsWith(fence)) fence = undefined;
      continue;
    }
    fence = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1];
    if (!fence) lines.push(line.trimEnd());
  }
  return lines;
}

// Throws only for a malformed record. Existing support PRs can omit the section.
export function websiteImpact(body, { issue, kind, planning = false }) {
  const lines = visibleLines(body);
  const sections = lines.filter(line => /^## Website impact$/i.test(line));
  if (!sections.length && kind !== 'implementation') return null;
  if (sections.length !== 1) throw new Error('Include one ## Website impact section.');
  const values = new Map();
  for (const line of lines.slice(lines.indexOf(sections[0]) + 1)) {
    if (/^#{1,2}\s/.test(line)) break;
    if (!line) continue;
    const field = /^([A-Za-z-]+):\s*(.+)$/.exec(line);
    if (!field || values.has(field[1])) throw new Error('Use one Website impact field per line, without duplicates.');
    const [, name, value] = field;
    if (/\b(?:TBD|TODO|FIXME)\b|^[-.?…]+$/i.test(value)) throw new Error(`Complete Website impact field ${name}.`);
    values.set(name, value);
  }
  const decision = values.get('Decision');
  const delivery = kind === 'website' && values.has('Origin');
  if (!delivery && !decisions.has(decision)) throw new Error('Choose one Website impact decision.');
  const expected = delivery ? ['Origin'] : ['Decision', ...decisions.get(decision)];
  for (const name of expected) {
    if (planning && name === 'Follow-up' && !values.has(name)) continue;
    if (!values.has(name)) throw new Error(`Website impact requires ${name}.`);
  }
  for (const name of values.keys()) {
    if (!expected.includes(name)) throw new Error(`Unexpected Website impact field ${name}.`);
  }
  if (values.has('Example') && !httpsLink(values.get('Example'))) throw new Error('Link the working example with an HTTPS URL.');
  const link = values.get(delivery ? 'Origin' : 'Follow-up');
  if (link && (!/^#[1-9]\d*$/.test(link) || !Number.isSafeInteger(Number(link.slice(1))) || Number(link.slice(1)) === issue)) {
    throw new Error('Link a separate website or originating issue with #N.');
  }
  return Object.fromEntries(values);
}
