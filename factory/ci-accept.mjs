// Run this script from the TRUSTED base checkout, never the candidate checkout.
import { spawnSync } from 'node:child_process';
import { lstat, readFile, realpath } from 'node:fs/promises';
import { resolve } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { json, options, root } from '../evaluation/lib/io.mjs';
import { evaluate } from '../evaluation/run.mjs';
import { acceptedPath, readBacklog } from '../evaluation/lib/contract.mjs';
import { isProtectedPath, nextCapability } from './backlog.mjs';
import { explorerEvidence, plannedEvidence } from './explorer-evidence.mjs';
import { checkLinks } from './evidence-links.mjs';
const opts=options(process.argv.slice(2));
if(!opts.candidate || !opts.base || !opts.capability)throw new Error('Required: --candidate <checkout> --base <trusted SHA> --capability <id>');
if(!/^[a-f0-9]{40}$/.test(opts.base))throw new Error('Expected a full trusted commit SHA');
if(opts.mode && opts.mode!=='review')throw new Error('Use --mode review before the PR adds its acceptance entry.');
if(opts.mode==='review' ? opts.event : !opts.event)throw new Error('Provide --mode review for builder review or --event <PR event> for the feature gate.');
const candidate=resolve(opts.candidate);
if(await realpath(candidate)===await realpath(root))throw new Error('Use separate trusted and candidate checkouts.');
function git(directory,...args) {
  const result=spawnSync('git',['-C',directory,...args],{encoding:'utf8',windowsHide:true});
  if(result.status!==0)throw new Error(result.stderr||String(result.error));
  return result.stdout;
}
if(git(root,'rev-parse','HEAD').trim()!==opts.base)throw new Error('Run from the trusted base checkout at --base.');
if(git(root,'status','--porcelain','--untracked-files=all').trim())throw new Error('The trusted base checkout must be clean.');
if(git(candidate,'status','--porcelain','--untracked-files=all').trim())throw new Error('Commit the candidate changes before trusted evaluation.');
const event=opts.event ? await json(resolve(opts.event)) : null;
const head=git(candidate,'rev-parse','HEAD').trim();
if(event && event.pull_request?.head?.sha!==head)throw new Error('Candidate checkout must match the PR head.');
const policy=await json('specs/policy.json');
const changed=git(candidate,'diff','--name-only','-z','--no-renames',opts.base,'HEAD').split('\0').filter(Boolean);
const protectedChanges=changed.filter(path=>path!==acceptedPath && isProtectedPath(path,policy));
if(protectedChanges.length)throw new Error(`Protected contract change requires a separate specification/evaluator review:\n${protectedChanges.join('\n')}`);
const requested=opts.capability;
const backlog=await readBacklog();
if(nextCapability(backlog)?.id!==requested)throw new Error('Evaluate the next ready capability from the trusted base.');
if(!changed.some(path=>path.startsWith('src/')))throw new Error('A feature PR must change product source.');
const acceptedFile=resolve(candidate,acceptedPath);
if(!(await lstat(acceptedFile)).isFile())throw new Error('Expected a regular accepted-capability file.');
const original=await json(acceptedPath);
const expected=opts.mode==='review'?original:[...original,requested];
if(!isDeepStrictEqual(await json(acceptedFile),expected)) {
  throw new Error(opts.mode==='review'?'The builder must leave acceptance unchanged.':`The feature PR must append only ${requested} to ${acceptedPath}.`);
}
if(event) {
  if(event.pull_request.base?.sha!==opts.base)throw new Error('Use the current PR base for evidence verification.');
  git(candidate,'merge-base','--is-ancestor',opts.base,head);
  checkLinks(event.pull_request.body??'',head,await plannedEvidence(requested,backlog.accepted));
}
const report=await evaluate({candidate,capability:requested,output:'artifacts/trusted-acceptance'});
console.log(JSON.stringify(report.summary));
if(report.summary.failed) process.exitCode=1;
else if(event) {
  const repository=(await json('factory/github-issues.json')).repository;
  const body=event.pull_request?.body??'';
  const embeds=new Set([...body.matchAll(/^!\[[^\]\r\n]+\]\((https:\/\/[^()\s]+)\)\s*$/gm)].map((match)=>match[1]));
  for(const { path } of explorerEvidence(report)) {
    const url=`https://raw.githubusercontent.com/${repository}/${head}/${path}`;
    const asset=resolve(candidate,path);
    const png=await lstat(asset).catch(()=>null);
    if(!embeds.has(url) || !png?.isFile() || !git(candidate,'ls-files','--',path).trim()
      || (await readFile(asset)).subarray(0,8).toString('hex')!=='89504e470d0a1a0a') {
      throw new Error(`Embed a committed explorer screenshot at the PR head: ${path}`);
    }
  }
}
