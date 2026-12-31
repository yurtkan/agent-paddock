import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { language, setLanguage, t, tIn } from "../agent-paddock/mods/agent-paddock/core/language.js";
import core from "../agent-paddock/mods/agent-paddock/core/language/core-tr.js";
import screens from "../agent-paddock/mods/agent-paddock/core/language/screens-tr.js";
import { validateSettings } from "../agent-paddock/mods/agent-paddock/core/settings.js";
import { boardState } from "../agent-paddock/mods/agent-paddock/core/resume.js";
import { taskText } from "../agent-paddock/mods/agent-paddock/core/task-prompt.js";
import { awaitingApproval } from "../agent-paddock/mods/agent-paddock/core/task-state.js";

const root = fileURLToPath(new URL("../agent-paddock/mods/agent-paddock/", import.meta.url));
const files = readdirSync(root, { recursive: true }).map((d) => d.replaceAll("\\", "/"))
  .filter((d) => /\.m?js$/.test(d) && !d.startsWith("core/language"));

// Extract literal text while retaining code inside template interpolations.
const ESCAPE = { n: "\n", t: "\t", r: "\r" };
function parse(source) {
  const strings = [];
  let i = 0;
  const escapeKey = () => { const k = source[++i]; i++; return ESCAPE[k] ?? k; };
  function code(closing) {
    let output = "";
    for (let depth = 0; i < source.length;) {
      const c = source[i];
      if (closing && c === "}" && !depth) { i++; return output; }
      if (c === "/" && source[i + 1] === "/") { while (i < source.length && source[i] !== "\n") i++; continue; }
      if (c === "/" && source[i + 1] === "*") { i = source.indexOf("*/", i) + 2; continue; }
      if (c === "/" && /(^|[(,=:[!&|?{};]|return|=>)\s*$/.test(output)) {
        for (let group = false; ++i < source.length && (group || source[i] !== "/");) {
          if (source[i] === "\\") i++;
          else if (source[i] === "[") group = true;
          else if (source[i] === "]") group = false;
        }
        i++;
        output += "0";
        continue;
      }
      if (c === '"' || c === "'" || c === "`") {
        const number = strings.push("") - 1;
        let text = "";
        for (i++; i < source.length && source[i] !== c;) {
          if (source[i] === "\\") text += escapeKey();
          else if (c === "`" && source.startsWith("${", i)) { i += 2; output += code(true); }
          else text += source[i++];
        }
        i++;
        strings[number] = text;
        output += `§${number}§`;
        continue;
      }
      depth += c === "{" ? 1 : c === "}" ? -1 : 0;
      output += c;
      i++;
    }
    return output;
  }
  return { code: code(false), strings };
}

/** Find the string positions inside calls to t and tIn. */
function callStrings(code) {
  const inside = new Set();
  const keys = new Set();
  for (const x of code.matchAll(/(?<![\w.])t(In)?\(/g)) {
    let i = x.index + x[0].length;
    const press = i;
    for (let depth = 1; i < code.length && depth; i++) depth += code[i] === "(" ? 1 : code[i] === ")" ? -1 : 0;
    const inner = code.slice(press, i - 1);
    for (const y of inner.matchAll(/§(\d+)§/g)) inside.add(Number(y[1]));
    // Read the key argument, including both forms of a plural message.
    const argumentsText = x[1] ? inner.replace(/^[^,]+,/, "") : inner;
    let end = 0;
    let depth = 0;
    for (; end < argumentsText.length; end++) {
      const char = argumentsText[end];
      if (char === "," && depth === 0) break;
      if ("([{".includes(char)) depth++;
      if (")]}".includes(char)) depth--;
    }
    for (const match of argumentsText.slice(0, end).matchAll(/(?:^|[?:]|\?\?)\s*§(\d+)§/g)) {
      keys.add(Number(match[1]));
    }
  }
  return { inside, keys };
}

const sources = files.map((file) => {
  const { code, strings } = parse(readFileSync(root + file, "utf8"));
  return { file, code, strings, ...callStrings(code) };
});
const dictionary = { ...core, ...screens };
const slots = (text) => [...new Set(text.match(/\{\w+\}/g) ?? [])].sort();

test("Every literal translation key exists in the dictionaries", () => {
  const missing = sources.flatMap(({ file, strings, keys }) =>
    [...keys].map((i) => strings[i]).filter((k) => !Object.hasOwn(dictionary, k)).map((k) => `${file}: ${k}`));
  assert.deepEqual(missing, []);
});

test("Translation entries are used and keys are unique across dictionaries", () => {
  const sourceStrings = new Set(sources.flatMap(({ strings }) => strings));
  assert.deepEqual(Object.keys(dictionary).filter((k) => !sourceStrings.has(k)), []);
  assert.deepEqual(Object.keys(core).filter((k) => Object.hasOwn(screens, k)), []);
});

test("Translations preserve placeholders", () => {
  for (const [key, translation] of Object.entries(dictionary)) {
    const translated = slots(translation);
    // Turkish needs a case suffix for this percentage.
    if (key === "Usage passed {threshold}%.") {
      assert.deepEqual(translated, ["{extra}", "{threshold}"], key);
    } else {
      assert.deepEqual(translated, slots(key), key);
    }
  }
});

test("Screen and shared text use translation keys", () => {
  // Allow fixed language labels that help users find their language in either locale.
  const free = new Set(["Türkçe", "Language / Dil"]);
  const remaining = sources.filter(({ file }) => /^(screens|shared)\//.test(file)).flatMap(({ file, strings, inside }) =>
    strings.flatMap((text, i) => {
      return !inside.has(i) && /[çğışöüÇĞİŞÖÜ]/.test(text) && !free.has(text) && !Object.hasOwn(dictionary, text)
        ? [`${file}: ${text}`] : [];
    }));
  assert.deepEqual(remaining, []);
});

test("English is the default and context, plurals and Turkish formatting are applied", (ctx) => {
  ctx.after(() => setLanguage("en"));
  assert.equal(language(), "en");
  setLanguage("invalid");
  assert.equal(t("{hours}h {minutes}m", { hours: 2, minutes: 51 }), "2h 51m");
  assert.equal(t("{n}%", { n: 62 }), "62%");
  assert.match(t({ one: "{n} helper agent will close too.", other: "{n} helper agents will close too." }, { n: 1 }), /agent will/);
  assert.match(t({ one: "{n} helper agent will close too.", other: "{n} helper agents will close too." }, { n: 2 }), /agents will/);
  assert.equal(t("setting|On"), "On");
  setLanguage("tr");
  assert.equal(t("{n}%", { n: 62 }), "%62");
  assert.equal(t("setting|On"), "Açık");
  const projects = { one: "{n} project", other: "{n} projects" };
  assert.equal(t(projects, { n: 1 }), "1 proje");
  assert.equal(t(projects, { n: 2 }), "2 proje");
});

test("Agent text uses the project language independently of the interface", (ctx) => {
  ctx.after(() => setLanguage("en"));
  const task = { stage: "review", criteria: [], dependsOn: [], question: null };
  setLanguage("tr");
  assert.match(boardState(task, { tasks: [] }, "en"), /^Latest state on the board:\nStage: review$/);
  assert.match(boardState(task, { tasks: [] }), /^Latest state/);
  assert.equal(tIn("en", "Rules:"), "Rules:");
  setLanguage("en");
  assert.match(boardState(task, { tasks: [] }, "tr"), /^Panodaki son durum:\nAşama: review$/);
});

test("Project language is optional and rejects unknown values", () => {
  assert.deepEqual(validateSettings({}), {});
  assert.deepEqual(validateSettings({ language: "tr" }), { language: "tr" });
  assert.throws(() => validateSettings({ language: "de" }), /Agent language/);
});

test("Both localized approval choices work and an explicit approval flag wins", () => {
  const task = (options, approval) => ({ stage: "waiting", previousStage: "review", question: { options, approval } });
  assert.equal(awaitingApproval(task(["Onayla"])), true);
  assert.equal(awaitingApproval(task(["Approve"])), true);
  assert.equal(awaitingApproval(task(["Approve"], false)), false);
});

/** Find declarations, parameters and destructuring that rebind a name. */
function shadowingBindings(code, name = "t") {
  const word = name.replaceAll("$", "\\$");
  const matches = [...code.matchAll(new RegExp(`\\b(?:const|let|var|function|class)\\s+${word}(?![\\w$])|(?<![\\w$.])${word}\\s*=>`, "g"))].map((x) => x[0]);
  const rebinds = new RegExp(`(?:^|[,{[:]|\\.\\.\\.)\\s*${word}\\s*(?=$|[,}\\]=])`);
  const patterns = [/(?<!\b(?:if|while|for|switch|catch)\s*)\(([^()]*)\)\s*(?:=>|\{)/g, /\b(?:const|let|var)\s*([[{][^=;]*?[\]}])\s*(?:=|of\b|in\b)/g];
  for (const pattern of patterns) {
    for (const [full, inner] of code.matchAll(pattern)) if (rebinds.test(inner)) matches.push(full);
  }
  return matches;
}

test("The translator binding cannot be shadowed in importing modules", () => {
  for (const example of ["const t = 1;", "for (const t of x) {}", "x.map((t) => t);", "x.map(t => t);", "function f(a, t) {}", "const { a: t } = b;", "const [a, t] = b;"]) {
    assert.notDeepEqual(shadowingBindings(example), [], example);
  }
  assert.deepEqual(shadowingBindings('t(§0§); x.map((k) => t(k, { t: 1 })); const a = { t };'), []);
  const remaining = sources.filter(({ code }) => /import\s*\{[^}]*(?<![\w$])t(?![\w$])[^}]*\}\s*from\s*§/.test(code))
    .flatMap(({ file, code }) => shadowingBindings(code.replace(/import\s*\{[^}]*\}\s*from\s*§\d+§;?/g, "")).map((binding) => `${file}: ${binding}`));
  assert.deepEqual(remaining, []);
});

test("Local names do not shadow imports", () => {
  const imports = /import\s*\{([^}]*)\}\s*from\s*§\d+§;?/g;
  const remaining = sources.flatMap(({ file, code }) => {
    const names = [...code.matchAll(imports)].flatMap(([, list]) => list.split(",").map((x) => x.trim().split(/\s+as\s+/).pop()).filter(Boolean));
    const body = code.replace(imports, "");
    return names.flatMap((name) => shadowingBindings(body, name).map((binding) => `${file}: ${name} in ${binding}`));
  });
  assert.deepEqual(remaining, []);
});

test("Task instructions use the project language independently of the interface", (ctx) => {
  ctx.after(() => setLanguage("en"));
  const task = { number: 3, name: "Title", criteria: [{ name: "Ölçüt", completed: false }], dependsOn: [], stage: "review", question: null };
  const install = (interfaceName, project, role) => {
    setLanguage(interfaceName);
    return taskText({ language: project, command: "node board.mjs", path: "/p", task, role, resume: true, board: { tasks: [] },
      resumed: null, toSave: null, instructions: "Kendi talimatım" });
  };
  const width = install("tr", "en", "reviewer");
  assert.match(width, /^Task T-3: Title\n/);
  assert.match(width, /--option "Approve"/);
  assert.match(width, /Latest state on the board:/);
  assert.match(width, /\nKendi talimatım$/);
  assert.doesNotMatch(width, /Kurallar|Onayla|Proje klasörü/);
  assert.equal(install("en", "en", "reviewer"), width);
  assert.equal(install("tr", undefined, "reviewer"), width);
  const tr = install("en", "tr", "reviewer");
  assert.match(tr, /^Görev T-3: Title\n/);
  assert.match(tr, /--option "Onayla"/);
  assert.match(tr, /Panodaki son durum:/);
  assert.doesNotMatch(tr, /Rules|Approve|Project folder/);
  assert.match(install("tr", "en", "writer"), /move 3 review/);
});
