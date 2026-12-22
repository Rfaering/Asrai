export function capabilityStage(capability, accepted) {
  if (accepted.has(capability.id)) return 'accepted';
  if (capability.specification === 'deferred') return 'deferred';
  return capability.dependencies.every((id) => accepted.has(id)) ? 'ready' : 'blocked';
}

export function priorityOrder(capabilities) {
  return capabilities.toSorted((a, b) => a.priority - b.priority);
}

export function nextCapability({ capabilities, accepted }) {
  return priorityOrder(capabilities).find(item => capabilityStage(item, accepted) === 'ready');
}

export function isProtectedPath(path, policy) {
  return policy.protectedPaths.some((entry) => entry.endsWith('/') ? path.startsWith(entry) : path === entry);
}
