// Merge shortcuts without shadowing bindings in broader or narrower scopes.
export function mergeKeys(existing, packageData) {
  const result = { ...existing };
  const skipped = [];
  for (const [section, keyList] of Object.entries(packageData)) {
    const target = { ...existing[section] };
    for (const [key, action] of Object.entries(keyList)) {
      if (target[key] === action) continue;
      const conflict = ["global", "terminal", "layout:agent-paddock", "mod:agent-paddock"]
        .some((label) => Object.hasOwn(existing[label] ?? {}, key));
      if (conflict) skipped.push({ section, key });
      else target[key] = action;
    }
    result[section] = target;
  }
  return { result, skipped };
}
