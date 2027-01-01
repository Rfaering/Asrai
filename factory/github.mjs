// Deterministic issue drafts; publication remains an explicit agent/owner action.
import { json, root, writeJson } from '../evaluation/lib/io.mjs';
import { mkdir, writeFile } from 'node:fs/promises';
import { lstatSync } from 'node:fs';
import { resolve } from 'node:path';
import { authoredCases, readBacklog, readFrameCases } from '../evaluation/lib/contract.mjs';
import { impactPrompt } from './website-impact.mjs';
import { capabilityStage } from './backlog.mjs';

function scopeFor({ id, milestone, referenceBehaviour }) {
  const source = referenceBehaviour?.source;
  // The original flowchart entries register discovery notes as provenance.
  const legacy = (milestone === 'flowchart-core-v1' && source === 'docs/reference-discovery.md') ||
    (milestone === 'later' && /^docs\/discoveries\/fc01[45]-[a-z-]+\.md$/.test(source));
  const scope = legacy ? 'specs/flowchart-core.md' : source;
  if (!/^specs\/[a-z0-9-]+\.md$/.test(scope) ||
      !lstatSync(resolve(root, scope), { throwIfNoEntry: false })?.isFile()) {
    throw new Error(id + ' has no registered scope specification. Check referenceBehaviour.source.');
  }
  return scope;
}

export function capabilityIssue(capability, fixtures, links={}, accepted=new Set(), frameCases=[]) {
  const frames=frameCases.filter(f=>f.capability===capability.id);
  const example=frames[0]??fixtures.find(f=>f.checks.some(c=>c.capability===capability.id));
  let dependencies=capability.dependencies.length?capability.dependencies.map(id=>links[id]?`- ${id}: #${links[id]}`:`- ${id}`).join('\n'):'None.';
  if (capability.queueAfter) {
    const id = capability.queueAfter;
    dependencies += `\n\nWait for acceptance of ${id}${links[id] ? ' (#' + links[id] + ')' : ''} before implementation.`;
  }
  const expected=example?.samples??example?.diagnostic??example?.checks.find(c=>c.operation==='preview' && c.capability===capability.id)?.expected??example?.checks.find(c=>c.capability===capability.id)?.expected;
  const stage=capabilityStage(capability,accepted);
  const progress=stage==='accepted'||stage==='deferred'?[`stage:${stage}`]:[];
  const deferred=capability.specification==='deferred';
  const evaluation=capability.queue === 'superseded' ? 'Superseded. Keep the examples for historical comparison only.' :
    capability.queue === 'deferred' ? 'Deferred. A reviewed queue change is required before implementation.' :
    deferred ? 'Discover the behavior and propose executable criteria in a specification PR before implementation.' :
    `A separate review agent runs trusted evaluation for ${capability.id}, its dependencies and all accepted regressions. The reviewer and orchestrator inspect the final images separately. Merging under the [risk and handoff policy](https://github.com/Rfaering/Asrai/blob/main/docs/github-workflow.md#risk-and-handoff) records acceptance.`;
  const evidence=deferred || capability.queue
    ?'Explain the proposed contract and its scope, show versioned reference observations and executable examples, and describe remaining unknowns.'
    :'- Explain the technical changes and affected interfaces with a worked source and result.\n- List the related tests and embed screenshots from the live Asrai test explorer showing matching expectations.\n- Summarize independent review and trusted checks. Use `Closes #N` and include the capability acceptance entry in this feature PR.';
  const xy=capability.id.startsWith('XY');
  const purpose=capability.id === 'FC059'
    ? 'Fold a connected group in the viewer. Keep the surrounding boxes, pin and original paths. Mermaid observations cover only expanded static input.'
    : capability.id === 'FC058'
    ? 'Choose an endpoint in Trace. Compare directed paths, preserve parallel arrows and show when the result exceeds the limit. Mermaid observations cover only the static source.'
    : capability.id === 'FC057'
    ? 'Trace possible connections from a pin. Count each reachable step once and keep every matching arrow. Mermaid observations cover only the static source.'
    : capability.id === 'FC056'
    ? 'Select a node in the optional viewer. Only incident arrows carry pulses. Mermaid observations cover the static source alone.'
    : capability.id === 'FC055'
    ? 'Preview immediate connections in the optional viewer. Mermaid observations cover only the source. Keep static SVG inert.'
    : capability.id === 'FC054'
    ? 'Optional icons extend Asrai syntax. The reference rejects the icon declarations.'
    : deferred?'This issue reserves a place for a separate specification.':xy?'One independently reviewable XY bar chart increment.':frames.length?'This is one independently reviewable Asrai animation increment.':'This is one bounded increment toward independently parsing, laying out and rendering Mermaid-compatible flowcharts. It does not authorize broader Mermaid support.';
  const scope=scopeFor(capability);
  const reference=frames.length || deferred ? capability.referenceBehaviour.version:`Mermaid ${capability.referenceBehaviour.version}`;
  const criteria=capability.acceptanceCriteria.length?capability.acceptanceCriteria:frames.map(({id})=>`${id}:renderFrame`);
  return {
    title:`[${capability.id}] ${capability.description}`,
    labels:['kind:capability',...progress,capability.priority===1?'priority:high':'priority:normal'],
    body:`<!-- asrai-capability:${capability.id} -->\n## Desired outcome\n\n${capability.description}.\n\n${purpose}\n\n## Scope and interfaces\n\nCapability: **${capability.id}** · Milestone: **${capability.milestone}** · Factory priority: **${capability.priority}**.\n\nThe implementation agent must explain which source → validation → model → scene → SVG boundary changes, its input/output contract, error behavior and downstream consumers. Use the existing [protocol](https://github.com/Rfaering/Asrai/blob/main/specs/protocol.md) and [scope](https://github.com/Rfaering/Asrai/blob/main/${scope}); avoid speculative modules.\n\n## Example input and expected result\n\n${example?'```text\n'+example.source+'\n```\n\nExpected contract data (not an implemented result):\n\n```json\n'+JSON.stringify(expected,null,2)+'\n```':'No executable example is approved yet. The deliverable is a discovery/specification proposal, not product implementation.'}\n\n## Website impact\n\n${impactPrompt}\n\n## Dependencies\n\n${dependencies}\n\n## Acceptance criteria\n\n${criteria.length?criteria.map(c=>'- [ ] `'+c+'`').join('\n'):'- [ ] A bounded specification and independently verified executable examples are reviewed before implementation.'}\n\n${evaluation}\n\n## Evidence required in the PR\n\n${evidence}\n\n## Reference and work rules\n\nReference: ${reference}; [discovery](https://github.com/Rfaering/Asrai/blob/main/${capability.referenceBehaviour.source}). The [factory workflow](https://github.com/Rfaering/Asrai/blob/main/docs/github-workflow.md) defines the agent handoffs and PR evidence.\n`,
  };
}
if(process.argv[1]&&resolve(process.argv[1])===resolve(root,'factory/github.mjs')) {
  if(process.argv[2]!=='export')throw new Error('Usage: node factory/github.mjs export');
  const {capabilities,accepted}=await readBacklog(),fixtures=await authoredCases();
  const frameCases=await readFrameCases();
  const {issues:links}=await json('factory/github-issues.json');
  await mkdir(resolve(root,'.factory/github'),{recursive:true});
  const index=[];
  for(const capability of capabilities) {const issue=capabilityIssue(capability,fixtures,links,accepted,frameCases);await writeFile(resolve(root,'.factory/github',capability.id+'.md'),issue.body);index.push({capability:capability.id,...issue});}
  await writeJson('.factory/github/issues.json',index);console.log(`Exported ${index.length} issue drafts to .factory/github/. No network changes made.`);
}
