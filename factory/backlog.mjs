export function capabilityStage(capability, accepted) {
  if (accepted.has(capability.id)) return 'accepted';
  if (capability.specification === 'deferred') return 'deferred';
  return capability.dependencies.every((id) => accepted.has(id)) ? 'ready' : 'blocked';
}

export function nextCapability({ capabilities, accepted }) {
  return capabilities
    .filter((capability) => capabilityStage(capability, accepted) === 'ready')
    .sort((a, b) => a.priority - b.priority)[0];
}

export function isProtectedPath(path, policy) {
  return policy.protectedPaths.some((entry) => entry.endsWith('/') ? path.startsWith(entry) : path === entry);
}
