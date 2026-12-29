import { rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { json, root, writeJson } from '../evaluation/lib/io.mjs';
import { acceptedPath, readBacklog } from '../evaluation/lib/contract.mjs';
import { capabilityStage, nextCapability, priorityOrder } from './backlog.mjs';
import { renderQueue } from './queue.mjs';
const backlog=await readBacklog();
const github=await json('factory/github-issues.json');
const issueFor=c=>`https://github.com/${github.repository}/issues/${github.issues[c.id]}`;
if(process.argv[2]==='queue') {
  console.log(renderQueue(backlog,github,process.argv[3]));
} else if(process.argv[2]==='status') {
  for(const c of priorityOrder(backlog.capabilities))console.log(`${c.id} ${capabilityStage(c,backlog.accepted).padEnd(10)} ${c.description} · ${issueFor(c)}`);
} else if(process.argv[2]==='next') {
  const taskPath = resolve(root, '.factory/task.json');
  const workflow = 'factory/workflow.json';
  const { stages } = await json(workflow);
  const capability = nextCapability(backlog);
  if (!capability) {
    await rm(taskPath, { force: true });
    console.log('No ready capability. Check specifications, holds and dependencies with npm run factory:queue.');
    console.log(`Use /${stages.explore.skill} for an open question or /${stages.spec.skill} for a chosen direction.`);
    process.exitCode = 1;
  } else {
    const read=['AGENTS.md','specs/protocol.md','docs/development.md','docs/github-workflow.md'];
    if(capability.id.startsWith('FC'))read.push('specs/flowchart-core.md');
    if(capability.referenceBehaviour.source.startsWith('specs/'))read.push(capability.referenceBehaviour.source);
    const packet = {
      schemaVersion: 1,
      capability,
      issue: issueFor(capability),
      read,
      workflow,
      skill: stages.implement.skill,
      implementationPaths: ['src/', 'tests/'],
      evaluateCommand: `npm run evaluate -- --capability ${capability.id}`,
      acceptancePath: acceptedPath,
    };
    await writeJson(taskPath, packet);
    console.log(JSON.stringify(packet, null, 2));
  }
} else throw new Error('Usage: node factory/cli.mjs next|status|queue [revision]');
