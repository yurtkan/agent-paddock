// Treat Turkish dotted and dotless I alike in search.
export const searchText = (text) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\u0131/g, "i");

export function search(records, query) {
  const words = searchText(query).trim().split(/\s+/).filter(Boolean);
  return records.filter(({ name, bottom = "", match = "" }) => {
    const text = searchText(`${name} ${bottom} ${match}`);
    return words.every((k) => text.includes(k));
  });
}

export function lastSelection(screen, path, screens, projectExists) {
  return { screen: screens.includes(screen) ? screen : "overview", path: projectExists ? path : null };
}

export function notificationHidden(screen, selected, target, terminal) {
  return screen === "overview" ||
    (["tasks", "office"].includes(screen) && (!selected || selected === target.path)) ||
    (screen === "terminal" && Boolean(terminal) && terminal === target.address);
}

export const questionIdentity = (path, task) => JSON.stringify([path, task.number, task.question.time]);

// Herdr positions overlays in window pixels. Size and margins are in logical pixels.
// The card is 400 logical pixels wide with a 12-pixel window margin.
const CARD_WIDTH = 400;
export const CARD_EDGE = 12;

export function notificationPlacement({ width: viewportWidth, height: height }, zoom, contentHeight) {
  const edge = CARD_EDGE;
  const width = Math.min(CARD_WIDTH, Math.floor(viewportWidth / zoom - 2 * edge));
  const maxHeight = Math.floor(height / zoom - 2 * edge);
  if (width < 1 || maxHeight < 1) return null;
  return {
    width, maxHeight,
    at: {
      x: viewportWidth - (edge + width) * zoom,
      y: height - (edge + Math.min(contentHeight ?? 0, maxHeight)) * zoom,
    },
  };
}
