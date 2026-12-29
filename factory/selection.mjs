import { execFileSync } from 'node:child_process';
import { capabilityStage, nextCapability, prerequisites, priorityOrder } from './backlog.mjs';

function reader(repository, main) {
  if (!/^[a-f0-9]{40}$/.test(main)) throw new Error('Expected the fetched main commit.');
  return path => execFileSync('git', ['show', main + ':' + path], {
    cwd: repository, encoding: 'utf8', windowsHide: true,
  });
}

// Read one fetched revision, even when the working tree contains an unmerged spec.
// Only factory:next in the trusted checkout can issue a build packet.
export function plan(repository, issue, main) {
  if (issue !== undefined && (!/^[1-9]\d*$/.test(issue) || !Number.isSafeInteger(Number(issue)))) {
    throw new Error('Expected a positive issue number within the safe integer range.');
  }
  const blob = reader(repository, main);
  const read = path => JSON.parse(blob(path));
  const { capabilities } = read('specs/capabilities.json');
  const accepted = new Set(read('specs/accepted.json'));
  const { issues } = read('factory/github-issues.json');
  const next = nextCapability({ capabilities, accepted });
  if (issue !== undefined) {
    const requested = capabilities.find(c => String(issues[c.id]) === issue);
    if (!requested) return { main, action: 'inspect-issue', issue: Number(issue) };
    if (requested !== next) return {
      main, action: 'stop', capability: requested.id,
      stage: capabilityStage(requested, accepted), next: next?.id,
      missing: prerequisites(requested).filter(id => !accepted.has(id)),
    };
  }
  if (!next) return { main, action: 'empty', remaining: priorityOrder(capabilities).filter(c => !accepted.has(c.id)).map(c => ({
    id: c.id, stage: capabilityStage(c, accepted), missing: prerequisites(c).filter(id => !accepted.has(id)),
  })) };
  return { main, action: 'engine', capability: next.id, issue: issues[next.id] };
}

export function start(repository, main, argument) {
  const read = reader(repository, main);
  const stage = argument === '--spec' ? 'spec' : 'implement';
  const workflow = read('factory/workflow.json');
  const skill = JSON.parse(workflow).stages[stage].skill;
  if (!/^asrai-[a-z-]+$/.test(skill)) throw new Error('Missing or invalid workflow skill.');
  const skillPath = '.agents/skills/' + skill + '/SKILL.md';
  const instructions = {
    'AGENTS.md': read('AGENTS.md'),
    [skillPath]: read(skillPath),
    'docs/github-workflow.md': read('docs/github-workflow.md'),
    'factory/workflow.json': workflow,
  };
  if (Object.values(instructions).some(text => !text.trim())) throw new Error('Empty main instructions.');
  const selection = stage === 'spec' ? { main, action: 'spec' } : plan(repository, argument, main);
  return { ...selection, instructions };
}
