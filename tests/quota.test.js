import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { parseAgy, parseClaude, parseCodex, weeklyPoints, addQuotaHistory, forecast } from "../agent-paddock/mods/agent-paddock/core/quota.js";

const now = Date.parse("2026-12-22T01:30:53.494Z");
const hours = 60 * 60 * 1000;

test("Weekly history deduplicates readings and keeps at most 400 points per tool", () => {
  const weekly = { id: "weekly", windowMinutes: 10080, reset: now + hours, percent: 39 };
  const tool = { id: "claude", state: "ok", dataTime: now, windows: [weekly] };
  const add = (pastEntries, readAt, ...toolList) => addQuotaHistory(pastEntries, { readAt, toolList });
  const first = add([], now, tool);
  assert.equal(add(first, now + hours, tool), first);
  assert.equal(add(first, now + 29 * 60_000, { ...tool, dataTime: now + 60_000 }), first);
  assert.equal(add(first, now + hours, { ...tool, id: "codex" }).length, 2);
  assert.equal(add(first, now + hours, { ...tool, windows: [{ ...weekly, reset: now + 2 * hours }] }).length, 2);
  const previous = Array.from({ length: 400 }, (_, i) => ({ ...first[0], time: i, dataTime: i }));
  const hash = [...previous, ...previous.map((p) => ({ ...p, id: "codex" }))];
  const result = add(hash, now + hours, { ...tool, dataTime: now + hours });
  assert.equal(result.length, 800);
  assert.equal(result.find((p) => p.id === "claude").time, 1);
  assert.equal(result.find((p) => p.id === "codex").time, 0);
});

test("Weekly points allow up to five minutes of reset drift", () => {
  const weekly = { id: "weekly", windowMinutes: 10080, reset: now + hours, percent: 39 };
  const point = { id: "claude", time: now - hours, reset: weekly.reset + 5 * 60_000, percent: 30 };
  const pastEntries = [
    point,
    { ...point, time: now - 2 * hours, reset: point.reset + 1 },
    { ...point, time: now - 3 * hours, id: "codex" },
    { ...point, time: now, percent: 38 },
  ];
  assert.deepEqual(weeklyPoints(pastEntries, "claude", weekly, now), [[now - hours, 30], [now, 39]]);
  assert.deepEqual(weeklyPoints([], "claude", weekly, now), [[now, 39]]);
});

test("An expired read lock prevents stale quota data from overwriting a newer result", async (t) => {
  let time = now;
  let data;
  const requests = [];
  t.mock.method(Date, "now", () => time);
  const mock = Symbol.for("agent-paddock-quota-data-test");
  globalThis[mock] = {
    checking: () => false,
    knownAgents: async () => [],
    setShared: (_name, next) => { data = next; },
    shared: () => data,
    window: () => ({ visible: true }),
    activeScreen: () => "terminal",
    readQuota: () => new Promise((resolve) => requests.push(resolve)),
    localStorage: { getItem: () => null, setItem: () => {} },
  };
  t.after(() => { delete globalThis[mock]; });
  const path = new URL("../agent-paddock/mods/agent-paddock/shared/quota-data.js", import.meta.url);
  const core = new URL("../core/quota.js", path).href;
  const source = readFileSync(path, "utf8")
    .replace(/import .* from "(herdr|\.\/project\.js|\.\/quota\.js)";\n/g, "")
    .replace("\"../core/quota.js\"", JSON.stringify(core))
    .replace("\"../core/language.js\"", JSON.stringify(new URL("../core/language.js", path).href)) +
    '\nconst { checking, knownAgents, setShared, shared, window, activeScreen, readQuota, localStorage } = globalThis[Symbol.for("agent-paddock-quota-data-test")];';
  const { quotaLoading, refreshQuota } = await import("data:text/javascript;base64," + Buffer.from(source).toString("base64"));

  const previous = refreshQuota("terminal");
  time += 59_999;
  await refreshQuota("terminal", true);
  assert.equal(requests.length, 1);
  assert.equal(quotaLoading(), true);
  time += 1;
  assert.equal(quotaLoading(), false);
  const next = refreshQuota("terminal");
  assert.equal(requests.length, 2);
  requests[1]({ readAt: time, toolList: [] });
  await next;
  const lastData = data;
  requests[0]({ readAt: now, toolList: [{ id: "claude", state: "error", message: "Old error" }] });
  await previous;
  assert.equal(data, lastData);
  assert.equal(quotaLoading(), false);
});
const codexData = {
  limit_id: "codex",
  primary: { used_percent: 14, window_minutes: 10080, resets_at: 1798451796 },
  secondary: { used_percent: 10, window_minutes: 300, resets_at: 1797918448 },
};
const claudeData = {
  five_hour: { used_percentage: 41, resets_at: 1797918448 },
  seven_day: { used_percentage: 63, resets_at: 1798451796 },
};
const agyData = {
  command: { data: { groups: [
    { name: "Gemini Models", buckets: [
      { id: "gemini-weekly", window: "weekly", remaining_fraction: 0.00099, reset_time: "2026-12-26T23:23:18Z" },
    ] },
    { name: "Other models", buckets: [
      { window: "weekly", remaining_fraction: 0.3, reset_time: "2026-12-27T23:23:18Z" },
      { window: "weekly", remaining_fraction: 0, reset_time: "2026-12-20T00:00:00Z" },
    ] },
  ] } },
};

function temporaryHome(t) {
  const home = mkdtempSync(join(tmpdir(), "agent-paddock-quota-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  return home;
}

function scriptPath(script) {
  return fileURLToPath(new URL("../agent-paddock/mods/agent-paddock/tools/" + script, import.meta.url));
}

function env(home) {
  return { ...process.env, HOME: home, USERPROFILE: home, CODEX_HOME: join(home, "codex"), PATH: home };
}

function runScript(script, home, input, start) {
  const path = scriptPath(script);
  const args = start ? ["--input-type=module", "-e", start, path] : [path];
  const result = spawnSync(process.execPath, args, {
    env: env(home),
    input: input,
    encoding: "utf8",
    timeout: 20_000,
  });
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stderr, "");
  assert.match(result.stdout, /^[^\r\n]+\n$/);
  return result.stdout;
}

test("Codex windows match by duration and convert timestamps to milliseconds", () => {
  assert.deepEqual(parseCodex(codexData, now - 500, now), {
    id: "codex", name: "Codex", state: "ok", message: null, dataTime: now - 500,
    windows: [
      { id: "five-hour", percent: 10, windowMinutes: 300, reset: 1797918448000 },
      { id: "weekly", percent: 14, windowMinutes: 10080, reset: 1798451796000 },
    ],
  });
  assert.equal(parseCodex({ ...codexData, limit_id: "another-limit" }, now, now).state, "no-data");
  assert.equal(parseCodex({ ...codexData, limit_id: null }, now, now).state, "no-data");
});

test("Antigravity uses the highest usage among valid windows", () => {
  const quota = parseAgy(agyData, now);
  assert.equal(quota.dataTime, now);
  assert.deepEqual(quota.windows, [
    { id: "weekly", percent: (1 - 0.00099) * 100, windowMinutes: 10080, reset: Date.parse("2026-12-26T23:23:18Z") },
  ]);
});

test("Claude resets expired windows and accepts missing fields", () => {
  const quota = parseClaude({ dataTime: now, rate_limits: claudeData }, 1797918448000);
  assert.equal(quota.dataTime, now);
  assert.deepEqual(quota.windows, [
    { id: "five-hour", percent: 0, windowMinutes: 300, reset: null },
    { id: "weekly", percent: 63, windowMinutes: 10080, reset: 1798451796000 },
  ]);
  assert.equal(parseClaude({ rate_limits: { five_hour: { used_percentage: 0 } } }, now).windows[0].reset, null);
  assert.equal(parseClaude({ rate_limits: { five_hour: { resets_at: 1797918448 } } }, now).state, "no-data");
  assert.equal(parseCodex({ primary: { used_percent: 50 } }, null, now).state, "no-data");
  assert.equal(parseAgy(null, now).state, "no-data");
});

test("Forecast estimates exhaustion after at least five percent usage", () => {
  const quotaWindow = { percent: 80, windowMinutes: 300, reset: now + 2.5 * hours };
  assert.deepEqual(forecast(quotaWindow, now), {
    elapsedPercent: 50, forecastPercent: 160, completionTime: now + 0.625 * hours, exceeds: true,
  });
  assert.deepEqual(forecast({ ...quotaWindow, percent: 20 }, now), {
    elapsedPercent: 50, forecastPercent: 40, completionTime: null, exceeds: false,
  });
  assert.equal(forecast({ ...quotaWindow, reset: now + 4.8 * hours }, now).forecastPercent, null);
  assert.equal(forecast({ ...quotaWindow, reset: now + 4.75 * hours }, now).elapsedPercent, 5);
  assert.equal(forecast({ ...quotaWindow, reset: null }, now).forecastPercent, null);
});

test("Quota command finds Codex records across block boundaries despite an invalid Claude file", (t) => {
  const home = temporaryHome(t);
  const sessions = join(home, "codex", "sessions", "2026", "12", "22");
  mkdirSync(sessions, { recursive: true });
  mkdirSync(join(home, ".agent-paddock"));
  writeFileSync(join(home, ".agent-paddock", "claude-quota.json"), "{");
  const previous = JSON.stringify({ payload: { rate_limits: { primary: { used_percent: 1, window_minutes: 300 } } } });
  const next = JSON.stringify({
    timestamp: new Date(now).toISOString(),
    payload: { rate_limits: { primary: { used_percent: 10, window_minutes: 300 } } },
  });
  const queue = '\r\n{"payload":{"rate_limits":\n' + "x".repeat(256 * 1024);
  const switchMiddle = next.indexOf("rate_limits") + 5;
  const fill = 5 * 64 * 1024 - (next.length - switchMiddle + queue.length);
  const file = join(sessions, "old.jsonl");
  writeFileSync(file, previous + "\n" + next + queue + "x".repeat(fill));
  utimesSync(file, 1, 1);
  writeFileSync(join(sessions, "new.jsonl"), "invalid\n{}");
  const { toolList } = JSON.parse(runScript("quota.mjs", home));
  const [claude, codex, agy] = toolList;
  assert.equal(claude.state, "error");
  assert.equal(codex.windows[0].percent, 10);
  assert.equal(codex.dataTime, now);
  assert.equal(agy.state, "no-data");
});

test("Quota command reads only the twenty newest Codex session files", (t) => {
  const home = temporaryHome(t);
  const sessions = join(home, "codex", "sessions", "2026", "12", "22");
  mkdirSync(sessions, { recursive: true });
  for (let i = 0; i <= 20; i++) {
    const file = join(sessions, i + ".jsonl");
    writeFileSync(file, i === 0 ? JSON.stringify({ payload: { rate_limits: codexData } }) : "{}");
    utimesSync(file, i + 1, i + 1);
  }
  const { toolList } = JSON.parse(runScript("quota.mjs", home));
  assert.equal(toolList[0].message, "Shows up after you open Claude Code once.");
  assert.equal(toolList[1].state, "no-data");
});

test("Codex skips other limits and empty records and reads the old format", (t) => {
  const home = temporaryHome(t);
  const sessions = join(home, "codex", "sessions", "2026", "12", "22");
  mkdirSync(sessions, { recursive: true });
  const quotaWindow = (used_percent) => ({ used_percent, window_minutes: 300 });
  const row = (rate_limits) => JSON.stringify({ payload: { rate_limits } });
  const file = join(sessions, "old.jsonl");
  writeFileSync(file, [
    row({ primary: quotaWindow(17) }),
    row({ limit_id: "codex", primary: null, secondary: null }),
    row({ limit_id: "codex-other", primary: quotaWindow(92) }),
  ].join("\n"));
  utimesSync(file, 1, 1);
  writeFileSync(join(sessions, "new.jsonl"), row({ limit_id: "codex", primary: {} }));
  const { toolList } = JSON.parse(runScript("quota.mjs", home));
  assert.equal(toolList[1].windows[0].percent, 17);
});

test("Quota command reads Antigravity JSON", { skip: process.platform === "win32" }, (t) => {
  const home = temporaryHome(t);
  const bucket = { window: "weekly", remaining_fraction: 0.25, reset_time: "2099-01-01T00:00:00Z" };
  const json = JSON.stringify({ command: { data: { groups: [{ buckets: [bucket] }] } } });
  writeFileSync(join(home, "agy"), '#!/bin/sh\n[ "$1 $2" = "usage --json" ] || exit 1\nprintf "%s\\n" \'' + json + "'\n", {
    mode: 0o700,
  });
  const { toolList } = JSON.parse(runScript("quota.mjs", home));
  assert.equal(toolList[2].windows[0].percent, 75);
});

function runAgyOnWindows(home, hasExe) {
  const start = String.raw`
    import assert from "node:assert/strict";
    import cp from "node:child_process";
    import { syncBuiltinESMExports } from "node:module";
    import { pathToFileURL } from "node:url";
    import { promisify } from "node:util";

    Object.defineProperty(process, "platform", { value: "win32" });
    const exe = "C:\\Program Files\\Antigravity\\agy.EXE";
    const hasExe = ${hasExe};
    const commands = [];
    cp.execFile = () => assert.fail("Unexpected child process");
    cp.execFile[promisify.custom] = async (command, args, opts) => {
      commands.push(command);
      assert.equal(opts.shell, false);
      if (command === "agy") {
        const error = Object.assign(new Error("not found"), { code: "ENOENT" });
        throw error;
      }
      if (command === "where.exe") {
        assert.deepEqual(args, ["agy"]);
        return { stdout: "C:\\Antigravity\\agy.cmd\r\n" + (hasExe ? exe + "\r\n" : "") };
      }
      assert.equal(command, exe);
      assert.deepEqual(args, ["usage", "--json"]);
      assert.equal(opts.timeout, 15_000);
      const bucket = { window: "weekly", remaining_fraction: 0.2 };
      return { stdout: JSON.stringify({ command: { data: { groups: [{ buckets: [bucket] }] } } }) };
    };
    syncBuiltinESMExports();
    await import(pathToFileURL(process.argv[1]));
    assert.deepEqual(commands, hasExe ? ["agy", "where.exe", exe] : ["agy", "where.exe"]);
  `;
  return JSON.parse(runScript("quota.mjs", home, undefined, start)).toolList[2];
}

test("Windows runs the Antigravity executable from where.exe without a shell", (t) => {
  assert.equal(runAgyOnWindows(temporaryHome(t), true).windows[0].percent, 80);
});

test("Windows reports missing Antigravity when only a cmd wrapper is present", (t) => {
  const agy = runAgyOnWindows(temporaryHome(t), false);
  assert.equal(agy.state, "no-data");
  assert.equal(agy.message, "Antigravity command not found.");
});

test("Quota lookup gives the login shell 15 seconds, the script 20 and caches Node", async (t) => {
  const mock = Symbol.for("agent-paddock-quota-test-herdr");
  const calls = [];
  globalThis[mock] = {
    appHome: () => "/Herdr Test",
    checking: () => false,
    window: () => ({ platform: "macos" }),
    async exec(command, args, opts) {
      calls.push({ command, args, opts });
      if (command === "node") throw new Error("PATH is empty");
      const stdout = command === "/bin/sh" ? "\u001b]7;file://mac/\u0007\u001b]1337;shell=zsh\u0007__paddock_node__/nvm/node\n" : "{\"readAt\":1,\"toolList\":[]}";
      return { code: 0, stdout, stderr: "" };
    },
  };
  t.after(() => { delete globalThis[mock]; });
  const path = new URL("../agent-paddock/mods/agent-paddock/shared/quota.js", import.meta.url);
  const source = readFileSync(path, "utf8")
    .replace("\"../core/language.js\"", JSON.stringify(new URL("../core/language.js", path).href))
    .replace(
    /import .* from "herdr";/,
    'const { exec, appHome, checking, window } = globalThis[Symbol.for("agent-paddock-quota-test-herdr")];',
  );
  const { readQuota, runNode } = await import("data:text/javascript;base64," + Buffer.from(source).toString("base64"));
  assert.deepEqual(await readQuota(), { readAt: 1, toolList: [] });
  await runNode("board.mjs", ["list"], { cwd: "/project" });
  assert.deepEqual(calls.map(({ command, opts }) => [command, opts.timeout]), [
    ["node", 5000], ["/bin/sh", 15_000], ["/nvm/node", 20_000], ["/nvm/node", 30_000],
  ]);
  assert.deepEqual(calls[3].args, ["/Herdr Test/mods/agent-paddock/tools/board.mjs", "list"]);
  assert.equal(calls[3].opts.cwd, "/project");
});

test("Claude writes one status line and persists only quota fields", (t) => {
  const home = temporaryHome(t);
  const file = join(home, ".agent-paddock", "claude-quota.json");
  const state = (data) => runScript("claude-status.mjs", home, data);
  const input = JSON.stringify({
    model: { display_name: "Claude\nSonnet" },
    context_window: { used_percentage: 17 },
    rate_limits: { ...claudeData, seven_day: { ...claudeData.seven_day, surplus: "data" } },
    session_id: "not-stored",
  });
  assert.equal(state(input), "Claude Sonnet · Context 17% · 5 h 41% · Week 63%\n");
  const text = readFileSync(file, "utf8");
  const record = JSON.parse(text);
  assert.deepEqual(Object.keys(record).sort(), ["dataTime", "rate_limits"]);
  assert.ok(Number.isFinite(record.dataTime));
  assert.deepEqual(record.rate_limits, claudeData);
  assert.deepEqual(readdirSync(join(home, ".agent-paddock")), ["claude-quota.json"]);
  const { toolList } = JSON.parse(runScript("quota.mjs", home));
  assert.equal(toolList[0].state, "ok");
  assert.equal(toolList[0].dataTime, record.dataTime);
  assert.equal(state("{"), "Claude · Context —\n");
  assert.equal(state("{}"), "Claude · Context —\n");
  assert.equal(readFileSync(file, "utf8"), text);
  assert.equal(existsSync(join(home, ".claude")), false);
});

test("Claude preserves status output when writing the cache fails", (t) => {
  const home = temporaryHome(t);
  writeFileSync(join(home, ".agent-paddock"), "not a folder");
  const input = JSON.stringify({ rate_limits: { five_hour: claudeData.five_hour } });
  assert.equal(runScript("claude-status.mjs", home, input), "Claude · Context — · 5 h 41%\n");
});

test("Claude refreshes the timestamp when the quota reading is repeated", (t) => {
  const home = temporaryHome(t);
  const file = join(home, ".agent-paddock", "claude-quota.json");
  runScript("claude-status.mjs", home, JSON.stringify({ rate_limits: claudeData }));
  const previousTime = Date.UTC(2025, 0, 1);
  writeFileSync(file, JSON.stringify({ dataTime: previousTime, rate_limits: claudeData }));

  runScript("claude-status.mjs", home, JSON.stringify({ rate_limits: { five_hour: claudeData.five_hour } }));
  const current = JSON.parse(readFileSync(file, "utf8"));
  assert.ok(current.dataTime > previousTime);
  assert.deepEqual(current.rate_limits, claudeData);
});

test("Claude merges windows and rejects older or regressing usage", (t) => {
  const home = temporaryHome(t);
  const file = join(home, ".agent-paddock", "claude-quota.json");
  const write = (rate_limits) => runScript("claude-status.mjs", home, JSON.stringify({ rate_limits }));
  const read = () => readFileSync(file, "utf8");
  const quotaWindow = claudeData.five_hour;
  write(claudeData);
  const previous = read();
  write({ five_hour: { used_percentage: 90, resets_at: quotaWindow.resets_at - 1 } });
  write({ five_hour: { ...quotaWindow, used_percentage: 11 } });
  assert.equal(read(), previous);

  const increased = { ...quotaWindow, used_percentage: 50 };
  write({ five_hour: increased });
  assert.deepEqual(JSON.parse(read()).rate_limits, { ...claudeData, five_hour: increased });

  const next = { used_percentage: 2, resets_at: quotaWindow.resets_at + 1 };
  write({ five_hour: next });
  assert.deepEqual(JSON.parse(read()).rate_limits, { ...claudeData, five_hour: next });

  writeFileSync(file, "{");
  write({ five_hour: next });
  assert.deepEqual(JSON.parse(read()).rate_limits, { five_hour: next });
});

test("Concurrent Claude status lines preserve each other's windows", async (t) => {
  const home = temporaryHome(t);
  const { five_hour, seven_day } = claudeData;
  await Promise.all([{ five_hour }, { seven_day }].map(async (rate_limits) => {
    const processName = spawn(process.execPath, [scriptPath("claude-status.mjs")], {
      env: env(home),
      stdio: ["pipe", "ignore", "pipe"],
    });
    let stderr = "";
    processName.stderr.setEncoding("utf8").on("data", (component) => { stderr += component; });
    processName.stdin.end(JSON.stringify({ rate_limits }));
    const [code] = await once(processName, "close");
    assert.equal(code, 0, stderr);
  }));
  const record = JSON.parse(readFileSync(join(home, ".agent-paddock", "claude-quota.json"), "utf8"));
  assert.deepEqual(record.rate_limits, claudeData);
});
