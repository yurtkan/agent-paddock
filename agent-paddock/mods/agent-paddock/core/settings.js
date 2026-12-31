import { t } from "./language.js";
export const TOOLS = ["claude", "codex", "agy"];
export const DEFAULT = "default";
export const MODEL_FLAG = { claude: "--model", codex: "-m", agy: "--model" };
export const modelValid = (model) => typeof model === "string" &&
  (model === DEFAULT || /^[A-Za-z0-9][A-Za-z0-9._:+-]{0,79}$/.test(model));
const object = (v) => v && typeof v === "object" && !Array.isArray(v);
// Allow one U+FE0F emoji presentation selector. Reject repeated selectors.
const hiddenInstructionCharacter = /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f\p{Cf}\p{Co}\p{Cs}\p{Cn}\p{Zl}\p{Zp}]|\uFE0F{2}|(?!\uFE0F)\p{Default_Ignorable_Code_Point}/u;
const fields = (v, permissions) => object(v) && Object.keys(v).every((k) => permissions.includes(k));

export function validateSettings(data) {
  if (!fields(data, ["writer", "reviewer", "instructions", "language"])) {
    throw new Error(t("Only the writer, reviewer, instructions and language fields are allowed."));
  }
  const result = {};
  for (const role of ["writer", "reviewer"]) {
    if (!(role in data)) continue;
    const selection = data[role];
    if (!fields(selection, ["tool", "model"]) || !TOOLS.includes(selection.tool) || !modelValid(selection.model)) {
      throw new Error(t(role === "writer" ? "Enter a valid tool and model name for the writer."
        : "Enter a valid tool and model name for the reviewer."));
    }
    result[role] = { tool: selection.tool, model: selection.model };
  }
  if ("instructions" in data) {
    if (typeof data.instructions !== "string" || data.instructions.length > 4000 ||
        hiddenInstructionCharacter.test(data.instructions)) {
      throw new Error(t("Instructions must be plain text of at most 4000 characters."));
    }
    result.instructions = data.instructions.trim() ? data.instructions : "";
  }
  // Default agent instructions to English.
  if ("language" in data) {
    if (!["en", "tr"].includes(data.language)) throw new Error(t("Agent language must be en or tr."));
    result.language = data.language;
  }
  return result;
}

export function parseSettings(text) {
  if (text === null) return {};
  let data;
  try {
    data = JSON.parse(text.replace(/^\uFEFF/, ""));
  } catch {
    throw new Error(t("Invalid JSON."));
  }
  return validateSettings(data);
}

export function taskDefaults(settingsData) {
  return {
    writer: settingsData.writer ?? { tool: "claude", model: DEFAULT },
    reviewer: settingsData.reviewer ?? { tool: "codex", model: DEFAULT },
  };
}

export function agentArgv(argv, tool, model) {
  if (!modelValid(model)) throw new Error(t("Invalid model name. Choose a valid model."));
  return model === DEFAULT ? [...argv] : [...argv, MODEL_FLAG[tool], model];
}
