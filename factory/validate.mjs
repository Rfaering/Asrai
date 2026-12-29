import { operationFor } from '../evaluation/lib/operations.mjs';
import { prerequisites } from './backlog.mjs';

// Only these capabilities receive the corresponding cases from generatedChecks.
const generated = new Map([
  ['FC007', ['generated:statement-permutations']],
  ['FC012', ['generated:alpha-renaming', 'generated:whitespace-invariance']],
]);

export function validateBacklog(document,fixtures,accepted,frameCases=[]) {
  const errors=[];
  if(document.schemaVersion!==1 || !Array.isArray(document.capabilities))return ['invalid capability document'];
  const caps=document.capabilities,byId=new Map(caps.map(c=>[c.id,c]));
  if(byId.size!==caps.length)errors.push('duplicate capability id');
  if(!Array.isArray(accepted))return ['invalid accepted-capability list'];
  const acceptedIds=new Set(accepted);
  if(acceptedIds.size!==accepted.length || accepted.some(id=>byId.get(id)?.specification!=='specified'))errors.push('invalid accepted capability');
  for(const c of caps) {
    const allowed=['id','priority','milestone','description','referenceBehaviour','dependencies','acceptanceCriteria','specification','queue','queueAfter'];
    if(Object.keys(c).some(key=>!allowed.includes(key)))errors.push(`${c.id} unknown field`);
    if ('queue' in c && (!['deferred','superseded'].includes(c.queue) || acceptedIds.has(c.id))) {
      errors.push(`${c.id} invalid queue state`);
    }
    if ('queueAfter' in c && (!byId.has(c.queueAfter) || c.dependencies?.includes(c.queueAfter) || 'queue' in c)) {
      errors.push(`${c.id} invalid queue prerequisite`);
    }
    if(!/^(?:FC|XY)\d{3}$/.test(c.id) || typeof c.description!=='string' || !c.description || !Number.isInteger(c.priority) || c.priority<1 || typeof c.milestone!=='string' || !['specified','deferred'].includes(c.specification))errors.push(`invalid capability ${c.id}`);
    for(const key of ['dependencies','acceptanceCriteria']) {
      if(!Array.isArray(c[key]) || c[key].some(v=>typeof v!=='string') || new Set(c[key]).size!==c[key].length)errors.push(`${c.id} invalid ${key}`);
    }
    if(!c.referenceBehaviour?.version || !c.referenceBehaviour?.source || !Array.isArray(c.referenceBehaviour?.fixtures))errors.push(`${c.id} missing reference provenance`);
    if(c.specification==='specified' && !c.acceptanceCriteria?.length)errors.push(`${c.id} has no executable acceptance`);
    if(c.specification==='deferred' && c.acceptanceCriteria?.length)errors.push(`${c.id} is deferred with acceptance criteria`);
    for(const dep of c.dependencies??[])if(!byId.has(dep)||dep===c.id)errors.push(`${c.id} invalid dependency ${dep}`);
    for(const id of c.referenceBehaviour?.fixtures??[])if(!fixtures.some(f=>f.id===id)&&!frameCases.some(f=>f.id===id&&f.capability===c.id))errors.push(`${c.id} unknown fixture ${id}`);
    const expected=fixtures.flatMap(f=>f.checks.filter(k=>k.capability===c.id).map(k=>`${f.id}:${k.operation}`));
    expected.push(...(generated.get(c.id) ?? []));
    if(c.specification==='specified')expected.push(...frameCases.filter(f=>f.capability===c.id).map(f=>`${f.id}:renderFrame`));
    for(const criterion of expected)if(!c.acceptanceCriteria?.includes(criterion))errors.push(`${c.id} missing criterion ${criterion}`);
    for(const criterion of c.acceptanceCriteria??[])if(!expected.includes(criterion))errors.push(`${c.id} unknown criterion ${criterion}`);
    if(acceptedIds.has(c.id) && prerequisites(c).some(d=>!acceptedIds.has(d)))errors.push(`${c.id} accepted before its dependencies`);
  }
  const visiting=new Set(),done=new Set();
  function visit(id) {if(visiting.has(id)){errors.push('capability dependency cycle');return;}if(done.has(id)||!byId.has(id))return;visiting.add(id);for(const dep of prerequisites(byId.get(id)))visit(dep);visiting.delete(id);done.add(id);}
  caps.forEach(c=>visit(c.id));
  const ids=new Set();
  for(const f of fixtures) {
    if(ids.has(f.id))errors.push('duplicate fixture id');ids.add(f.id);
    if(typeof f.source!=='string'||typeof f.oracle?.accepted!=='boolean'||!Array.isArray(f.checks))errors.push(`invalid fixture ${f.id}`);
    for(const check of f.checks??[])if(byId.get(check.capability)?.specification!=='specified'||!operationFor(check.operation)||!check.expected)errors.push(`invalid fixture check ${f.id}`);
  }
  const transitions = new Map([['subgraph-endpoint','FC042'], ['subgraph-direction','FC043']]);
  for (const f of fixtures) {
    if (f.supersedes) {
      const earlier = fixtures.find(old => old.id === f.supersedes);
      const successor = transitions.get(f.supersedes);
      if (!successor || !earlier || earlier.source !== f.source || !f.graph ||
          !earlier.checks.some(c => c.capability === 'FC014' && c.expected.diagnosticCode === 'ASRAI_UNSUPPORTED') ||
          !f.checks.every(c => c.capability === successor)) errors.push('Invalid subgraph transition ' + f.id);
      transitions.delete(f.supersedes);
    }
    if (f.graph && (!f.checks.some(c => c.operation === 'validate' && c.expected.accepted === true) ||
        !f.checks.some(c => c.operation === 'parse' && c.expected.ordered) ||
        !f.checks.some(c => c.operation === 'layout') || !f.checks.some(c => c.operation === 'render'))) {
      errors.push('Incomplete extension coverage ' + f.id);
    }
  }
  if (byId.has('FC043') && transitions.size) errors.push('Missing subgraph transition');
  for(const f of frameCases) {
    if(ids.has(f.id))errors.push(`duplicate fixture id ${f.id}`);ids.add(f.id);
    if(!byId.get(f.capability)?.referenceBehaviour?.fixtures?.includes(f.id))errors.push(`unregistered frame fixture ${f.id}`);
  }
  return errors;
}
