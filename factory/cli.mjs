import { json, writeJson } from '../evaluation/lib/io.mjs';
import { acceptedPath, nextCapability, readBacklog } from './backlog.mjs';
const caps=await readBacklog();
let github;try{github=await json('factory/github-issues.json');}catch(error){if(error.code!=='ENOENT')throw error;}
const issueFor=c=>github?.issues[c.id]?`https://github.com/${github.repository}/issues/${github.issues[c.id]}`:null;
if(process.argv[2]==='status') {
  for(const c of caps)console.log(`${c.id} ${c.status.padEnd(12)} ${c.description}${issueFor(c)?' · '+issueFor(c):''}`);
} else if(process.argv[2]==='next') {
  const capability=nextCapability(caps);
  if(!capability){console.log('No ready capability. Review blocked dependencies or specify the next milestone.');process.exitCode=1;}
  else {
    const packet={schemaVersion:1,capability,issue:issueFor(capability),read:['AGENTS.md','specs/flowchart-core.md','specs/protocol.md','docs/development.md','docs/github-workflow.md'],workflow:'factory/workflow.json',implementationPaths:['src/','tests/'],evaluateCommand:`npm run evaluate -- --capability ${capability.id}`,acceptancePath:acceptedPath,completion:'Merge the reviewed feature PR with its acceptance entry and explorer evidence.'};
    await writeJson('.factory/task.json',packet);console.log(JSON.stringify(packet,null,2));
  }
} else throw new Error('Usage: node factory/cli.mjs next|status');
