import { normalizePathKey } from "./path.js";

export function spaceFolder({ cwd, folder, root, saved = [], home, platform }) {
  if (!cwd) return folder;
  const key = normalizePathKey(cwd, platform);
  const homeKey = home && normalizePathKey(home, platform);
  const separator = platform === "windows" ? "\\" : "/";
  const depth = (path) => path.split(separator).filter(Boolean).length;
  const rootKey = root && normalizePathKey(root, platform);
  let selection = rootKey && (rootKey !== homeKey || rootKey === key) ? root : null;
  let deepest = selection ? depth(rootKey) : -1;
  for (const path of saved) {
    if (!path) continue;
    const candidate = normalizePathKey(path, platform);
    if (candidate === homeKey && candidate !== key) continue;
    const prefix = candidate.endsWith(separator) ? candidate : candidate + separator;
    if (candidate !== key && !key.startsWith(prefix)) continue;
    const deep = depth(candidate);
    if (deep <= deepest && candidate !== rootKey) continue;
    selection = path;
    deepest = deep;
  }
  return selection ?? cwd;
}

export function firstTerminals(panes) {
  const first = new Map();
  for (const p of panes) if (p.terminal && !first.has(p.tab)) first.set(p.tab, p);
  return first;
}

export function observeSpace(s, pane) {
  return { cwd: pane?.cwd || null, folder: s.folder, branch: pane ? pane.branch ?? null : s.branch ?? null };
}

/** Keep the observed path separate from the adopted path. Accept the first observation immediately. */
export function trackSpace(previous, observation, now, { root, saved, home, platform }) {
  const key = observation.cwd && normalizePathKey(observation.cwd, platform);
  const start = previous?.key === key ? previous.start : now;
  const same = previous?.adopted === key;
  const ready = key === null || root !== undefined;
  if (previous && !same && (now - start < 5000 || !ready)) {
    return { ...previous, key, start };
  }
  return {
    key, start, adopted: key,
    folder: spaceFolder({ ...observation, root, saved, home, platform }),
    branch: observation.branch,
  };
}
