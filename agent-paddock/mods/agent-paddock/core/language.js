// Resolve the language at render time so an open screen can switch languages.
import core from "./language/core-tr.js";
import screens from "./language/screens-tr.js";
export { languageLabel, languageOptions } from "./language/core-tr.js";

let selected = "en";
export const setLanguage = (code) => { selected = code === "tr" ? "tr" : "en"; };
export const language = () => selected;

const lookup = (dictionary, key) => Object.hasOwn(dictionary, key) ? dictionary[key] : undefined;

export const t = (message, values) => tIn(selected, message, values);

/** Agent instructions use the project's language independently of the UI. */
export function tIn(code, message, values = {}) {
  const key = typeof message === "string" ? message : values.n === 1 ? message.one : message.other;
  const fallback = key.replace(/^[a-z]+\|/, "");
  const text = code === "tr" ? lookup(core, key) ?? lookup(screens, key) ?? fallback : fallback;
  return text.replace(/\{(\w+)\}/g, (placeholder, name) =>
    Object.hasOwn(values, name) ? String(values[name]) : placeholder);
}
