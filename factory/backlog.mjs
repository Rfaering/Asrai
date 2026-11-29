import { json } from '../evaluation/lib/io.mjs';

export const acceptedPath = 'specs/accepted.json';

export async function readBacklog(read = json) {
  const [{ capabilities }, accepted] = await Promise.all([
    read('specs/capabilities.json'), read(acceptedPath),
  ]);
  return capabilities.map((capability) => ({
    ...capability,
    status: accepted.includes(capability.id) ? 'accepted' : capability.status,
  }));
}

export function nextCapability(backlog) {
  const accepted = new Set(backlog.filter(({ status }) => status === 'accepted').map(({ id }) => id));
  return backlog
    .filter(({ status, dependencies }) => status === 'pending' && dependencies.every((id) => accepted.has(id)))
    .sort((a, b) => a.priority - b.priority)[0];
}

export function isProtectedPath(path, policy) {
  return policy.protectedPaths.some((entry) => entry.endsWith('/') ? path.startsWith(entry) : path === entry);
}
