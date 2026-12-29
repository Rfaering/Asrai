import { capabilityStage, nextCapability, prerequisites, priorityOrder } from './backlog.mjs';

// Keep descriptions on one line and treat Markdown punctuation as literal text.
function plain(text) {
  return text.replace(/\s+/g, ' ').replace(/[\\`*_{}[\]()<>|~]/g, '\\$&');
}

export function renderQueue(backlog, { repository, issues }, revision) {
  const url = `https://github.com/${repository}`;
  function link(id) {
    const number = issues[id];
    if (!Number.isSafeInteger(number) || number < 1) throw new Error(`Missing issue for ${id}`);
    return `[${id} #${number}](${url}/issues/${number})`;
  }
  const describe = item => `${link(item.id)} · ${plain(item.description)}`;
  const next = nextCapability(backlog);
  const groups = { ready: [], discovery: [], blocked: [], deferred: [], superseded: [] };
  for (const item of priorityOrder(backlog.capabilities)) {
    const stage = capabilityStage(item, backlog.accepted);
    if (stage === 'accepted') continue;
    const missing = stage === 'superseded' ? [] : prerequisites(item).filter(id => !backlog.accepted.has(id));
    const waiting = missing.length ? ' — needs ' + missing.map(link).join(', ') : '';
    const group = stage === 'deferred' && item.specification === 'deferred' ? 'discovery' : stage;
    groups[group].push(`- ${describe(item)}${waiting}`);
  }
  const lines = [
    '# Engine queue', '',
    revision ? `[Source revision ${revision.slice(0, 7)}](${url}/commit/${revision})` : 'Local preview',
    '', `**Next** · ${next ? describe(next) : 'No ready capability.'}`, '',
    'Readiness requires a specification, a place in the active queue and accepted prerequisites. Check the linked issue and open PRs for holds and work in progress.',
  ];
  for (const [key, title] of [
    ['ready', 'Ready in priority order'], ['discovery', 'Needs specification'],
    ['blocked', 'Waiting on dependencies'], ['deferred', 'Deferred'], ['superseded', 'Superseded'],
  ]) {
    const items = groups[key];
    lines.push('', `## ${title} (${items.length})`, '', items.join('\n') || 'None.');
  }
  return lines.join('\n');
}
