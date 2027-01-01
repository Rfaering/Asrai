import { readFile, appendFile, realpath } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync, spawnSync } from 'node:child_process';
import { json, options, root } from '../evaluation/lib/io.mjs';
import { acceptedPath, readBacklog } from '../evaluation/lib/contract.mjs';
import { isProtectedPath, nextCapability } from './backlog.mjs';
import { visibleLines, websiteImpact } from './website-impact.mjs';
import { riskRating } from './risk.mjs';
import { changes, checkProse } from './prose.mjs';
import { websitePullRequest } from './website-only.mjs';
import { plannedEvidence } from './explorer-evidence.mjs';
import { checkLinks } from './evidence-links.mjs';

export const sections=['Outcome','Architecture impact','Evidence'];
export const featureSections=['Worked example','Related tests','Review','How to verify'];

// Check the paths even for a factory PR that also changes the site.
function changesSite(path) {
  return path.startsWith('website/') && !/^website\/(?:test\/|evidence\/|[^/]+\.md$|\.gitignore$|browser-tools\.mjs$)/.test(path);
}

// GitHub attachment URLs do not identify media type. Reviewers check playback.
const attachment = /^https:\/\/github\.com\/user-attachments\/assets\/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
export function requireWebsiteDemo(body, files) {
  if (!files.some(changesSite)) return;
  const lines = visibleLines(body);
  const headings = lines.filter(line => /^## Demo$/i.test(line));
  if (headings.length !== 1) throw new Error('Include one ## Demo section with the Capture video for this website change.');
  let video = false;
  const description = [];
  for (const line of lines.slice(lines.indexOf(headings[0]) + 1)) {
    if (/^#{1,2}\s/.test(line)) break;
    if (attachment.test(line)) video = true;
    else if (!/^(?:\s|#|https?:|!|\[)/i.test(line)) description.push(line);
  }
  if (!video) throw new Error('Put the GitHub video attachment URL on its own line under ## Demo.');
  const text = description.join(' ').trim();
  if (!/\S\s+\S/.test(text) || /\b(TBD|TODO|FIXME)\b/i.test(text)) {
    throw new Error('Describe the action and visible result under ## Demo.');
  }
}

export function reviewMetadata(body='') {
  const clean=body.replace(/<!--[\s\S]*?-->/g,'');
  const kind=/^Change type: (implementation|factory|website|documentation)\s*$/m.exec(clean)?.[1];
  const capability=/^Capability: ((?:FC|XY)\d{3}|none)\s*$/m.exec(clean)?.[1];
  const issue=Number(/^Issue: #(\d+)\s*$/m.exec(clean)?.[1]);
  return {clean,kind,capability,issue};
}
export function classifyChanges(files,protectedPaths) {
  const product=files.some(path=>path.startsWith('src/'));
  if(!product && files.includes(acceptedPath))throw new Error('Acceptance entries must ship with their feature source.');
  const contract=files.some(path=>path!==acceptedPath && isProtectedPath(path,{protectedPaths}));
  if(product&&contract)throw new Error('Product implementation and protected acceptance changes require separate PRs.');
  if(product && files.some(path=>path.startsWith('website/')))throw new Error('Product and website changes require separate PRs.');
  if(product)return 'implementation';
  if(contract)return 'factory';
  return files.some(path=>path.startsWith('website/'))?'website':'documentation';
}
export function validateReview(body,files,policy,backlog,issues) {
  const failures=[],meta=reviewMetadata(body);
  let actualKind;
  try{actualKind=classifyChanges(files,policy.protectedPaths);}catch(error){failures.push(error.message);}
  if(!meta.kind)failures.push('Set Change type: implementation, factory, website or documentation.');
  if(meta.kind&&actualKind&&meta.kind!==actualKind)failures.push(`Changed paths require Change type: ${actualKind}.`);
  if(!Number.isInteger(meta.issue)||meta.issue<1)failures.push('Link the managing issue with Issue: #N.');
  if(!meta.capability)failures.push('Set Capability: FCxxx, XYxxx or none.');
  try {
    riskRating(body, files, policy);
  } catch (error) {
    failures.push(error.message);
  }
  try {
    websiteImpact(body, { kind: actualKind, issue: meta.issue });
    requireWebsiteDemo(body, files);
  } catch (error) {
    failures.push(error.message);
  }
  const required=meta.kind==='implementation'?[...sections,...featureSections]:sections;
  if(meta.kind==='implementation') {
    if(nextCapability(backlog)?.id!==meta.capability)failures.push('Implementation must name the next ready capability from the trusted base.');
    if(issues[meta.capability]!==meta.issue)failures.push('Use the managing issue mapped to the selected capability.');
    if(!files.includes(acceptedPath))failures.push(`Include the feature acceptance entry in ${acceptedPath}.`);
    if(!new RegExp(`^Closes #${meta.issue}\\s*$`,'mi').test(meta.clean))failures.push('Use Closes #N for the managing issue.');
  } else if(meta.capability!=='none')failures.push('Non-engine PRs must declare Capability: none.');
  for(const section of required) {
    const escaped=section.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
    const content=new RegExp(`^## ${escaped}\\r?\\n([\\s\\S]*?)(?=^## |$(?![\\s\\S]))`,'m').exec(meta.clean)?.[1]?.trim();
    if(!content||content.length<20||/\b(?:TBD|TODO|FCxxx)\b|#0\b/.test(content))failures.push(`Complete the ${section} section with concrete review information.`);
  }
  const example=/^## Worked example\r?\n([\s\S]*?)(?=^## |$(?![\s\S]))/m.exec(meta.clean)?.[1]??'';
  if(meta.kind==='implementation'&&!/```/.test(example))failures.push('Worked example needs a fenced input, command or output.');
  return {kind:actualKind,capability:meta.capability,issue:meta.issue,failures};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const opts=options(process.argv.slice(2));
  if(!opts.event||!opts.trusted||!opts.candidate)throw new Error('Required: --event <event.json> --trusted <base checkout> --candidate <head checkout>');
  const event=JSON.parse(await readFile(resolve(opts.event),'utf8')),pr=event.pull_request;
  if(!pr||!/^\d+$/.test(String(pr.number))||!/^[a-f0-9]{40}$/.test(pr.head?.sha))throw new Error('Expected a pull_request event with a full head SHA.');
  if(await realpath(opts.trusted)!==await realpath(root))throw new Error('Run the validator from the trusted checkout.');
  const trusted=spawnSync('git',['-C',root,'rev-parse','HEAD'],{encoding:'utf8',windowsHide:true});
  if(trusted.status!==0)throw new Error(trusted.stderr);
  const baseSha=trusted.stdout.trim();
  const diff=changes(opts.candidate,baseSha,pr.head.sha);
  const files=diff.map(file=>file.path);
  const {issues}=await json('factory/github-issues.json');
  const backlog=await readBacklog();
  const review=validateReview(pr.body??'',files,await json('specs/policy.json'),backlog,issues);
  let blockedEvidence=false;
  // Main may have added protected files since the branch forked. In that case
  // the two-tip diff looks mixed. Attribute product work to the branch itself.
  if(files.some(path=>path.startsWith('src/'))) {
    const fork=execFileSync('git',['-C',opts.candidate,'merge-base',baseSha,pr.head.sha],
      {encoding:'utf8',windowsHide:true}).trim();
    const product=fork===baseSha || changes(opts.candidate,fork,pr.head.sha).some(file=>file.path.startsWith('src/'));
    const capability=nextCapability(backlog)?.id;
    if(product && (pr.base?.sha!==baseSha || fork!==baseSha)) {
      review.failures.push('Update the branch to trusted base '+baseSha+' and repeat independent review and evidence verification.');
      blockedEvidence=true;
    }
    if(product && capability && capability===review.capability) {
      const evidence=await plannedEvidence(capability,backlog.accepted);
      try { checkLinks(pr.body??'',pr.head.sha,evidence); }
      catch(error) {
        review.failures.push(error.message);
        blockedEvidence=true;
      }
    }
  }
  if(process.env.GITHUB_OUTPUT&&blockedEvidence)await appendFile(process.env.GITHUB_OUTPUT,'evidence=blocked\n');
  const docs=review.kind==='documentation' ? checkProse(opts.candidate,baseSha,pr.head.sha,diff) : undefined;
  if(docs)review.failures.push(...docs);
  const prose=docs!==undefined && !review.failures.length;
  const website=review.kind==='website' && !review.failures.length && websitePullRequest(opts.candidate,baseSha,pr,diff);
  if(process.env.GITHUB_OUTPUT&&review.kind)await appendFile(process.env.GITHUB_OUTPUT,`kind=${review.kind}\ncapability=${review.capability??'none'}\nprose=${prose}\nwebsite=${website}\n`);
  const summary=`## PR review context\n\nChange type: **${review.kind??'invalid'}** · Issue: **#${review.issue||'?'}** · Capability: **${review.capability??'invalid'}**\n\n${review.kind==='implementation'?'The base-owned harness checks this feature before merge.':'Independent review confirms the risk rating before handoff.'}\n\n${review.failures.length?review.failures.map(f=>'- '+f).join('\n'):'The required review information is present.'}\n`;
  const selection=blockedEvidence ? 'Engine evidence blocked. Correct the PR and rerun all checks.' :
    website ? 'Website only. The full website build and browser tests remain required.' :
    prose ? 'Prose only. Checked nonempty Markdown, code fences and simple local links in '+files.join(', ')+'.' : 'Full checks selected.';
  if(process.env.GITHUB_STEP_SUMMARY)await appendFile(process.env.GITHUB_STEP_SUMMARY,summary+'\n'+selection+'\n');
  console.log(summary,selection);process.exitCode=review.failures.length?1:0;
}
