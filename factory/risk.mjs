import { isProtectedPath } from './backlog.mjs';
import { visibleLines } from './website-impact.mjs';

const levels = ['Minor', 'Medium', 'High'];
const fields = ['Rating', 'Reason', 'Behavior', 'Failure', 'Verification'];

// Paths can raise the minimum. Only independent review can confirm editorial scope.
function minimum(path, policy) {
  if (path === 'specs/accepted.json') return 'Medium';
  if (isProtectedPath(path, policy) || /^(docs\/(decisions\/|github-workflow\.md)|website\/engine\.json)/.test(path)) {
    return 'High';
  }
  return /^(README|(?:docs|website)\/.+)\.md$/.test(path) ? 'Minor' : 'Medium';
}

export function riskRating(body, files, policy) {
  const lines = visibleLines(body);
  const headers = lines.filter(line => /^## Risk$/i.test(line));
  if (headers.length !== 1) throw new Error('Include one ## Risk section.');
  const record = new Map();
  for (const line of lines.slice(lines.indexOf(headers[0]) + 1)) {
    if (/^#{1,2}\s/.test(line)) break;
    if (!line) continue;
    const [, name, value] = /^(\w+):\s*(.+)$/.exec(line) ?? [];
    if (!fields.includes(name) || record.has(name) || /\b(TODO|TBD|FIXME)\b|^[-.?…]+$/i.test(value)) {
      throw new Error('Complete each Risk field once on its own line.');
    }
    record.set(name, value);
  }
  const rating = record.get('Rating');
  if (record.size !== fields.length || !levels.includes(rating)) {
    throw new Error('Risk requires Rating (Minor, Medium or High), Reason, Behavior, Failure and Verification.');
  }
  for (const path of files) {
    const floor = minimum(path, policy);
    if (levels.indexOf(rating) < levels.indexOf(floor)) throw new Error('Risk must be at least ' + floor + ' for ' + path);
  }
  return rating;
}
