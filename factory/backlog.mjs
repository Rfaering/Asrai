// A delivery order can constrain selection without changing the checks run
// when evaluating an existing contract in isolation.
export function prerequisites(capability) {
  const dependencies = Array.isArray(capability.dependencies) ? capability.dependencies : [];
  return capability.queueAfter === undefined ? dependencies : [...dependencies, capability.queueAfter];
}

export function capabilityStage(capability, accepted) {
  if (accepted.has(capability.id)) return 'accepted';
  if (capability.queue === 'superseded') return 'superseded';
  if (capability.queue !== undefined || capability.specification !== 'specified' || !Array.isArray(capability.dependencies) ||
      !Array.isArray(capability.acceptanceCriteria) || !capability.acceptanceCriteria.length) return 'deferred';
  return prerequisites(capability).every((id) => accepted.has(id)) ? 'ready' : 'blocked';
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
