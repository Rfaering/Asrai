import { json, writeJson } from '../evaluation/lib/io.mjs';
import { acceptedPath, readBacklog } from '../evaluation/lib/contract.mjs';
import { capabilityStage, nextCapability } from './backlog.mjs';
const backlog=await readBacklog();
const github=await json('factory/github-issues.json');
const issueFor=c=>`https://github.com/${github.repository}/issues/${github.issues[c.id]}`;
if(process.argv[2]==='status') {
  for(const c of backlog.capabilities)console.log(`${c.id} ${capabilityStage(c,backlog.accepted).padEnd(8)} ${c.description} · ${issueFor(c)}`);
} else if(process.argv[2]==='next') {
  const capability=nextCapability(backlog);
  if(!capability){console.log('No ready capability. Review blocked dependencies or specify the next milestone.');process.exitCode=1;}
  else {
    const read=['AGENTS.md','specs/flowchart-core.md','specs/protocol.md','docs/development.md','docs/github-workflow.md'];
    if(capability.referenceBehaviour.source.startsWith('specs/'))read.push(capability.referenceBehaviour.source);
    const packet={schemaVersion:1,capability,issue:issueFor(capability),read,workflow:'factory/workflow.json',implementationPaths:['src/','tests/'],evaluateCommand:`npm run evaluate -- --capability ${capability.id}`,acceptancePath:acceptedPath};
    await writeJson('.factory/task.json',packet);console.log(JSON.stringify(packet,null,2));
  }
} else throw new Error('Usage: node factory/cli.mjs next|status');
