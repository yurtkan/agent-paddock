// Apply a theme from its base palette.

// Keep warning surfaces warm across palettes.
const theme = (id, name, r) => ({ id, name, ...Object.fromEntries(
  ["surface", "page", "terminal", "office", "side", "card", "shell", "elevated", "selected", "text", "muted", "accent", "accentText", "chip"]
    .map((space, i) => [space, r.split(" ")[i]])), blocked: "#46291f" });

export const THEMES = [
  { ...theme("paddock", "Paddock", "#091214 #0e191b #0a1416 #0a1113 #101b1d #142123 #0d1a1c #1b2b2d #273a3c #eaf3f1 #a9bebb #8fdccb #06211d #33494b"),
    onAccent: "#a9e8da", blocked: "#3a2a24" },
  theme("midnight", "Midnight blue", "#0a0f1a #0f1625 #0b111d #0a0f19 #111a29 #151f31 #0e1524 #1c2940 #2a3956 #e9eefa #a6b4d0 #8db8ff #071a38 #364766"),
  theme("twilight", "Twilight", "#110d19 #181325 #130f1d #100d18 #1a1528 #201a30 #161122 #2a2240 #3a3054 #f0ecf8 #b8aecd #c4a7f5 #1e0f3a #483d65"),
  theme("forest", "Forest", "#0b120d #111b14 #0d150f #0b110d #131e16 #18251b #101a13 #1f3023 #2c4231 #ecf4ec #a9bdab #a5d98a #102406 #38523e"),
  theme("charcoal", "Charcoal", "#101010 #171717 #121212 #0f0f0f #1a1a1a #202020 #151515 #292929 #383838 #efefef #b3b3b3 #c9ced6 #15181c #464646"),
];

export const ACCENTS = [
  ["#5fd4d4", "Turquoise"], ["#7db4ef", "Blue"], ["#c4a7f5", "Purple"], ["#f0a6c8", "Pink"],
  ["#f28b82", "Red"], ["#eed08a", "Yellow"], ["#a5d98a", "Green"],
];

export const SURFACES = [["scenery", "Scenery"], ["glass", "Desktop"], ["image", "Image"], ["plain", "Solid"]];
export const DEFAULT_SELECTION = { theme: "paddock", accent: null, surface: "scenery", glass: true, transparency: 70, backgroundTransparency: 60, image: null };
export const MAX_TRANSPARENCY = 90;

// Store uploaded backgrounds relative to the application folder.
const IMAGE_PATH = /^backgrounds\/agent-paddock-[0-9a-f]+\.(png|jpg|jpeg|webp)$/;
/** Return a supported lowercase image extension, or null. */
export const imageExtension = (path) => /\.(png|jpg|jpeg|webp)$/i.exec(path)?.[1].toLowerCase() ?? null;
const percent = (value, max, absent) => (Number.isFinite(value) ? Math.min(max, Math.max(0, Math.round(value))) : absent);

export const isColorValid = (color) => typeof color === "string" && /^#[0-9a-f]{6}$/i.test(color);

export function parseSelection(value) {
  return {
    theme: THEMES.some((t) => t.id === value?.theme) ? value.theme : DEFAULT_SELECTION.theme,
    accent: isColorValid(value?.accent) ? value.accent.toLowerCase() : null,
    surface: SURFACES.some(([z]) => z === value?.surface) ? value.surface : DEFAULT_SELECTION.surface,
    // Older selections may omit the transparency fields.
    glass: value?.glass !== false,
    transparency: percent(value?.transparency, MAX_TRANSPARENCY, DEFAULT_SELECTION.transparency),
    backgroundTransparency: percent(value?.backgroundTransparency, 100, DEFAULT_SELECTION.backgroundTransparency),
    image: typeof value?.image === "string" && IMAGE_PATH.test(value.image) ? value.image : null,
  };
}

const channels = (color) => [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
function brightness(color) {
  const [r, g, b] = channels(color).map((k) => (k / 255 <= 0.04045 ? k / 255 / 12.92 : ((k / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
/** WCAG contrast ratio for two hex colors. */
export function contrast(a, b) {
  const [light, dark] = [brightness(a), brightness(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}
const mix = (color, target, ratio) => "#" + channels(color)
  .map((k) => Math.round(k + (target - k) * ratio).toString(16).padStart(2, "0")).join("");

// Aim for 4.5:1 contrast on the accent, using the palette surface, white or black.
const selectText = (accent, surface) => (contrast(accent, surface) >= 4.5 ? surface
  : contrast(accent, "#ffffff") >= contrast(accent, "#000000") ? "#ffffff" : "#000000");

// Lighten the focus color until it reaches 3:1 against every surface.
function focusColor(accent, t) {
  const surfaces = [t.surface, t.page, t.terminal, t.office, t.side, t.card, t.elevated, t.selected];
  for (let ratio = 0; ; ratio += 0.1) {
    const color = mix(accent, 255, Math.min(ratio, 1));
    if (ratio >= 1 || surfaces.every((y) => contrast(color, y) >= 3)) return color;
  }
}

/** Derive accent, text, hover and focus colors from the selected palette. */
export function palette(selection) {
  const { theme: id, accent: chosen } = parseSelection(selection);
  const t = THEMES.find((x) => x.id === id);
  const accent = chosen ?? t.accent;
  const accentText = chosen ? selectText(accent, t.surface) : t.accentText;
  // Move the hover color away from the text color.
  const onAccent = (!chosen && t.onAccent)
    || (accentText === "#ffffff" ? mix(accent, 0, 0.2) : mix(accent, 255, 0.25));
  return { ...t, accent, accentText, onAccent, focusStroke: focusColor(accent, t) };
}

const alphaCode = (alpha) => Math.round(alpha * 255).toString(16).padStart(2, "0");

/** Desktop background opacity can range from solid to fully transparent. */
export const rootAlpha = (selection) => 1 - parseSelection(selection).backgroundTransparency / 100;

/** The moon is the brightest part of scenery.jpg. */
export const SCENERY_BRIGHTEST = "#585141";

const blend = (top, bottom, alpha) => "#" + channels(top)
  .map((k, i) => Math.round(k * alpha + channels(bottom)[i] * (1 - alpha)).toString(16).padStart(2, "0")).join("");

// These backgrounds can contain any color.
const unknownBackground = (surface) => surface === "glass" || surface === "image";

const alphas = new Map();
// Cache the opacity needed to keep muted text at 4.5:1.
function readableSurface(selection, color, requested, background) {
  const { theme: themeName } = parseSelection(selection);
  const key = `${themeName}|${color}|${requested}|${background}`;
  if (!alphas.has(key)) {
    const p = palette(selection);
    let alpha = requested;
    while (background && alpha < 1 && contrast(p.muted, blend(color, background, Math.round(alpha * 255) / 255)) < 4.5) alpha += 0.01;
    alphas.set(key, `${color}${alphaCode(Math.min(1, alpha))}`);
  }
  return alphas.get(key);
}

/** Glass panels use the configured transparency. Warn separately if the background can make text hard to read. */
export const glassBackground = (selection, transparency = parseSelection(selection).transparency) =>
  readableSurface(selection, palette(selection).side, 1 - transparency / 100,
    unknownBackground(parseSelection(selection).surface) ? null : SCENERY_BRIGHTEST);

/** Glass cards use at least 82% opacity for readability on white. */
export const cardBackground = (selection, space = "card") =>
  readableSurface(selection, palette(selection)[space], 1 - (parseSelection(selection).transparency / MAX_TRANSPARENCY) * 0.18,
    unknownBackground(parseSelection(selection).surface) ? "#ffffff" : SCENERY_BRIGHTEST);

/** Text outside a card needs a pill on unpredictable backgrounds when glass is enabled. */
export function labelBackground(selection) {
  const { surface, glass } = parseSelection(selection);
  return glass && unknownBackground(surface) ? cardBackground(selection) : null;
}

/** Check whether white behind the glass would reduce text contrast below 4.5:1. */
export function backgroundWarning(selection) {
  const { surface, glass, image } = parseSelection(selection);
  if (!unknownBackground(surface) || (surface === "image" && !image)) return false;
  const p = palette(selection);
  let background = surface === "glass" ? blend(p.page, "#ffffff", rootAlpha(selection)) : "#ffffff";
  if (glass) {
    const panel = glassBackground(selection);
    background = blend(panel.slice(0, 7), background, parseInt(panel.slice(7), 16) / 255);
  }
  return contrast(p.muted, background) < 4.5;
}

// Warning and state colors are shared by every theme.
export function themeColors(selection) {
  const p = palette(selection);
  return {
    background: `${p.surface}00`, surface: p.card, canvas: "#00000000", chrome: `${p.shell}d9`,
    popover: p.elevated, raised: p.elevated, hover: "#ffffff14", selected: p.selected,
    border: `${p.text}1f`, input: `${p.text}1f`, foreground: p.text, muted: p.muted, dim: p.muted,
    accent: p.accent, accent_foreground: p.accentText, solid: p.accent, solid_foreground: p.accentText,
    selection: p.selected, working: "#8fdccb", blocked: "#ffb08a", done: "#b3dd9c", idle: p.muted,
  };
}

// Map layout nodes with fixed backgrounds to palette colors.
const NODES = { screens: "page", "task-terminal-frame": "surface", main: "terminal", "terminal-question": "terminal", office: "office" };

// Set the stack frame for solid mode and the inner radius for glass mode.
const STACK = { radius: 12, border: { width: 1, color: "border" } };
const GLASS_BODY_RADIUS = 20;

function visit(node, operation) {
  operation(node);
  for (const c of node.children ?? []) visit(c, operation);
}

export function themeLayout(layoutData, selection) {
  const { surface, glass, image } = parseSelection(selection);
  const p = palette(selection);
  const next = JSON.parse(JSON.stringify(layoutData));
  // Preserve layout colors supplied by the user, including ANSI colors.
  next.colors = { ...layoutData.colors, ...themeColors(selection) };
  delete next.window_blur;
  if (surface === "scenery") next.background = { image: "mods/agent-paddock/scenery.jpg", fit: "cover" };
  else if (surface === "plain") next.background = { gradient: [p.shell, p.surface], angle: 165 };
  else if (surface === "glass") {
    // Herdr composites translucency over black unless window_blur is enabled.
    next.window_blur = true;
    next.background = `${p.page}${alphaCode(rootAlpha(selection))}`;
  } else next.background = { image: image ?? "mods/agent-paddock/scenery.jpg", fit: "cover" };
  visit(next, (d) => {
    const space = NODES[d.id];
    if (space) {
      d.background = p[space];
      if (d.content?.pane) d.content.pane.background = p[space];
    }
    // The terminal and office keep solid backgrounds in glass mode.
    if (d.id === "screens") {
      if (glass) {
        delete d.background;
        delete d.border;
        delete d.radius;
      } else Object.assign(d, { radius: STACK.radius, border: { ...STACK.border } });
    } else if (d.id === "terminal") {
      if (glass) Object.assign(d, { background: p.page, radius: GLASS_BODY_RADIUS });
      else {
        delete d.background;
        delete d.radius;
      }
    } else if (d.id === "office") {
      if (glass) d.radius = GLASS_BODY_RADIUS;
      else delete d.radius;
    }
  });
  return next;
}

const sorted = (v) => (Array.isArray(v) ? v.map(sorted) : v && typeof v === "object"
  ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])])) : v);

const signature = (layoutData, frame) => {
  const list = [layoutData.colors, layoutData.window_blur === true];
  visit(layoutData, (d) => {
    if (d === layoutData || NODES[d.id]) list.push(d.background, d.content?.pane?.background);
    if (frame && (d.id === "screens" || d.id === "office")) list.push(d.radius, d.border);
    if (frame && d.id === "terminal") list.push(d.background, d.radius);
  });
  return JSON.stringify(sorted(list));
};

/** Compare only layout fields controlled by the theme. */
export const themeSignature = (layoutData) => signature(layoutData, true);

/** Return the pre-glass signature when its frame matches the old package layout. */
export function previousSignature(layoutData) {
  let previous = true;
  visit(layoutData, (d) => {
    const edge = JSON.stringify(sorted(d.border));
    if (d.id === "screens") previous &&= d.radius === STACK.radius && edge === JSON.stringify(sorted(STACK.border));
    if (d.id === "office") previous &&= d.radius === undefined && d.border === undefined;
    if (d.id === "terminal") previous &&= d.radius === undefined && d.background === undefined;
  });
  return previous ? signature(layoutData, false) : null;
}

/** Only apply a theme at startup if the layout is recognized. */
export const isSelectionValid = (value) => THEMES.some((t) => t.id === value?.theme) &&
  SURFACES.some(([z]) => z === value.surface) && (value.accent == null || isColorValid(value.accent));

/** Detect when the selected Herdr theme overrides Paddock colors. */
export function themeOverridden(visible, selection) {
  const expected = themeColors(selection);
  return ["accent", "foreground", "muted", "popover", "surface", "selected"].some((name) =>
    typeof visible?.[name] === "string" && visible[name].slice(0, 7).toLowerCase() !== expected[name].slice(0, 7).toLowerCase());
}
