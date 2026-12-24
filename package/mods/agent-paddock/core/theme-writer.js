// Serialize theme writes and remember selections that shared state has not published yet.
// Write the file directly because layout.set rejects large layouts. Herdr reloads it.
import { t } from "./language.js";
import { previousSignature, themeLayout, themeSignature, DEFAULT_SELECTION } from "./themes.js";

function visit(node, operation) {
  if (!node) return;
  operation(node);
  for (const c of node.children ?? []) visit(c, operation);
}

// Preserve the active stack children across a theme write.
function keepScreens(target, current) {
  const selected = new Map();
  visit(current, (d) => { if (d.type === "stack" && d.active) selected.set(d.id, d.active); });
  visit(target, (d) => {
    const child = d.type === "stack" && selected.get(d.id);
    if (child && d.children?.some((c) => c.id === child)) d.active = child;
  });
}

function parse(text) {
  if (text === null) throw new Error(t("Layout file not found."));
  const layoutData = JSON.parse(text);
  if (!layoutData || typeof layoutData !== "object" || !layoutData.type) throw new Error(t("The layout file is broken."));
  return layoutData;
}

// A fresh install leaves the default theme fields in place.
const packageLayout = (layoutData) => themeSignature(layoutData) === themeSignature(themeLayout(layoutData, DEFAULT_SELECTION));

/** Serialize writes and coalesce pending changes. At startup, update only an existing theme we applied or the default layout just written by the installer. Skip unrecognized custom layouts. */
export function themeWriter({ read, write, selection, current, packageData, lastRecord, writeRecord }) {
  let ongoing = null;
  let again = false;
  let manual = true;
  async function one() {
    for (let attempt = 1; ; attempt++) {
      const text = await read();
      const layoutData = parse(text);
      const signature = themeSignature(layoutData);
      const digest = await packageData();
      const last = lastRecord();
      const save = (next) => writeRecord({ signature: next, packageData: digest });
      const refreshed = digest !== null && digest !== last?.packageData && packageLayout(layoutData);
      // Recognize signatures written before glass support.
      const lastState = signature === last?.signature || (last?.signature != null && previousSignature(layoutData) === last.signature);
      if (!manual && !lastState && !refreshed) return;
      const target = themeLayout(layoutData, selection());
      if (signature === themeSignature(target)) return save(signature);
      keepScreens(target, current());
      try {
        await write(`${JSON.stringify(target, null, 2)}\n`, text);
        return save(themeSignature(target));
      } catch (e) {
        // Rebuild from the latest file if another writer changed it.
        if (attempt >= 3) throw e;
      }
    }
  }
  async function order() {
    try {
      do {
        again = false;
        try {
          await one();
        } catch (e) {
          if (!again) throw e;
        }
      } while (again);
    } finally {
      ongoing = null;
    }
  }
  return ({ startup = false } = {}) => {
    // A user request queued during startup takes precedence over startup checks.
    if (ongoing) {
      again = true;
      manual ||= !startup;
    } else {
      manual = !startup;
      ongoing = order();
    }
    return ongoing;
  };
}

/** Keep the requested selection until shared state catches up. */
export function selectionCache(read, write) {
  let pending = null;
  const take = () => {
    const record = read();
    if (pending && Object.keys(pending).every((k) => pending[k] === record[k])) pending = null;
    return pending ?? record;
  };
  return {
    take,
    select(change) {
      pending = { ...take(), ...change };
      write(pending);
    },
  };
}
