import { readFile, appendFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { isDeepStrictEqual } from 'node:util';
import { options, writeJson } from '../evaluation/lib/io.mjs';
import { acceptedPath, isProtectedPath, nextCapability, readBacklog } from './backlog.mjs';

export const sections=['Outcome','Why this change','Interfaces and responsibilities','Worked example','Evidence','How to verify','Limitations and follow-up'];
export function reviewMetadata(body='') {
  const clean=body.replace(/<!--[\s\S]*?-->/g,'');
  const kind=/^Change type: (implementation|factory|documentation)\s*$/m.exec(clean)?.[1];
  const capability=/^Capability: (FC\d{3}|none)\s*$/m.exec(clean)?.[1];
  const issue=Number(/^Issue: #(\d+)\s*$/m.exec(clean)?.[1]);
  return {clean,kind,capability,issue};
}
export function classifyChanges(files,protectedPaths) {
  const product=files.some(path=>path.startsWith('src/'));
  if(!product && files.includes(acceptedPath))throw new Error('Acceptance entries must ship with their feature source.');
  const contract=files.some(path=>path!==acceptedPath && isProtectedPath(path,{protectedPaths}));
  if(product&&contract)throw new Error('Product implementation and protected acceptance changes require separate PRs.');
  return product?'implementation':contract?'factory':'documentation';
}
export function validateReview(body,files,policy,backlog) {
  const failures=[],meta=reviewMetadata(body);
  let actualKind;
  try{actualKind=classifyChanges(files,policy.protectedPaths);}catch(error){failures.push(error.message);}
  if(!meta.kind)failures.push('Set Change type: implementation, factory or documentation.');
  if(meta.kind&&actualKind&&meta.kind!==actualKind)failures.push(`Changed paths require Change type: ${actualKind}.`);
  if(!Number.isInteger(meta.issue)||meta.issue<1)failures.push('Link the managing issue with Issue: #N.');
  if(!meta.capability)failures.push('Set Capability: FCxxx or none.');
  const required=meta.kind==='implementation'?[...sections,'Related tests','Review']:sections;
  if(meta.kind==='implementation') {
    if(nextCapability(backlog)?.id!==meta.capability)failures.push('Implementation must name the next ready capability from the trusted base.');
    if(!files.includes(acceptedPath))failures.push(`Include the feature acceptance entry in ${acceptedPath}.`);
    if(!new RegExp(`^Closes #${meta.issue}\\s*$`,'mi').test(meta.clean))failures.push('Use Closes #N for the managing issue.');
    if(!/!\[[^\]\n]+\]\(https:\/\/raw\.githubusercontent\.com\/[^/\s]+\/[^/\s]+\/[a-f0-9]{40}\/docs\/reviews\/FC\d{3}\/[^/)\s]+\.png\)/.test(meta.clean)) {
      failures.push('Embed explorer screenshots using immutable commit URLs.');
    }
  } else if(meta.capability!=='none')failures.push('Factory and documentation PRs must declare Capability: none.');
  for(const section of required) {
    const escaped=section.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
    const content=new RegExp(`^## ${escaped}\\r?\\n([\\s\\S]*?)(?=^## |$(?![\\s\\S]))`,'m').exec(meta.clean)?.[1]?.trim();
    if(!content||content.length<20||/\b(?:TBD|TODO|FCxxx)\b|#0\b/.test(content))failures.push(`Complete the ${section} section with concrete review information.`);
  }
  const example=/^## Worked example\r?\n([\s\S]*?)(?=^## |$(?![\s\S]))/m.exec(meta.clean)?.[1]??'';
  if(!/```/.test(example))failures.push('Worked example needs a fenced input, command or output.');
  return {kind:actualKind,capability:meta.capability,issue:meta.issue,failures};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const opts=options(process.argv.slice(2));
  if(!opts.event||!opts.trusted||!opts.candidate)throw new Error('Required: --event <event.json> --trusted <base checkout> --candidate <head checkout>');
  const event=JSON.parse(await readFile(resolve(opts.event),'utf8')),pr=event.pull_request;
  if(!pr||!/^\d+$/.test(String(pr.number))||!/^[a-f0-9]{40}$/.test(pr.head?.sha))throw new Error('Expected a pull_request event with a full head SHA.');
  const readTrusted=async path=>JSON.parse(await readFile(resolve(opts.trusted,path),'utf8'));
  const trusted=spawnSync('git',['-C',resolve(opts.trusted),'rev-parse','HEAD'],{encoding:'utf8',windowsHide:true});
  if(trusted.status!==0)throw new Error(trusted.stderr);
  const baseSha=trusted.stdout.trim();
  const diff=spawnSync('git',['-C',resolve(opts.candidate),'diff','--name-only','-z','--no-renames',baseSha,pr.head.sha],{encoding:'utf8',windowsHide:true});
  if(diff.status!==0)throw new Error(diff.stderr);
  const files=diff.stdout.split('\0').filter(Boolean);
  const policy=await readTrusted('specs/policy.json');
  // The transition PR introduces the acceptance list. Use the base-owned validator for all subsequent PRs.
  let backlog;
  let reviewFiles=files;
  try { backlog=await readBacklog(readTrusted); }
  catch(error) {
    if(error.code!=='ENOENT' || !files.includes(acceptedPath) || files.some(path=>path.startsWith('src/')))throw error;
    const legacy=(await readTrusted('specs/capabilities.json')).capabilities;
    const migrated=JSON.parse(await readFile(resolve(opts.candidate,acceptedPath),'utf8'));
    if(!isDeepStrictEqual(migrated,legacy.filter(({status})=>status==='accepted').map(({id})=>id))) {
      throw new Error('The migration must preserve the previously accepted capabilities.');
    }
    reviewFiles=files.filter(path=>path!==acceptedPath);
    backlog=[];
  }
  const review=validateReview(pr.body??'',reviewFiles,policy,backlog);
  await writeJson(resolve(opts.output??'artifacts/review/context.json'),{...review,files,baseSha,headSha:pr.head.sha});
  if(process.env.GITHUB_OUTPUT&&review.kind)await appendFile(process.env.GITHUB_OUTPUT,`kind=${review.kind}\ncapability=${review.capability??'none'}\n`);
  const summary=`## PR review context\n\nChange type: **${review.kind??'invalid'}** · Issue: **#${review.issue||'?'}** · Capability: **${review.capability??'invalid'}**\n\n${review.kind==='implementation'?'The base-owned harness checks this feature before merge.':'Owner review covers this '+review.kind+' proposal.'}\n\n${review.failures.length?review.failures.map(f=>'- '+f).join('\n'):'The required review information is present.'}\n`;
  if(process.env.GITHUB_STEP_SUMMARY)await appendFile(process.env.GITHUB_STEP_SUMMARY,summary);
  console.log(summary);process.exitCode=review.failures.length?1:0;
}
