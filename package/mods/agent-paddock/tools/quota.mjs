import { execFile } from "node:child_process";
import { open, readdir, readFile, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { join, win32 } from "node:path";
import { promisify } from "node:util";
import { parseAgy, parseClaude, parseCodex, quotaResult } from "../core/quota.js";

const runCommand = promisify(execFile);
const now = Date.now();

async function dateFiles(folder, depth = 0) {
  let inputs;
  try {
    inputs = await readdir(folder, { withFileTypes: true });
  } catch (error) {
    if (error.code === "ENOENT") return [];
    throw error;
  }

  const dateValue = [/^\d{4}$/, /^\d{2}$/, /^\d{2}$/][depth];
  const files = [];
  for (const input of inputs) {
    const path = join(folder, input.name);
    if (dateValue && input.isDirectory() && dateValue.test(input.name)) {
      files.push(...await dateFiles(path, depth + 1));
    } else if (!dateValue && input.isFile() && input.name.endsWith(".jsonl")) {
      try {
        files.push({ path, changedAt: (await stat(path)).mtimeMs });
      } catch (error) {
        if (error.code !== "ENOENT") throw error;
      }
    }
  }
  return files.sort((a, b) => b.changedAt - a.changedAt || b.path.localeCompare(a.path)).slice(0, 20);
}

async function quotaRow(file, press, last) {
  const row = Buffer.allocUnsafe(last - press);
  let readValue = 0;
  while (readValue < row.length) {
    const { bytesRead } = await file.read(row, readValue, row.length - readValue, press + readValue);
    if (!bytesRead) return null;
    readValue += bytesRead;
  }
  try {
    const event = JSON.parse(row.toString("utf8").trim());
    const rateLimits = event?.payload?.rate_limits;
    if (rateLimits && typeof rateLimits === "object" && !Array.isArray(rateLimits)) {
      return parseCodex(rateLimits, Date.parse(event.timestamp), now);
    }
  } catch {
    // The line may be incomplete while a writer is active.
  }
  return null;
}

async function readQuotaFromEnd(path) {
  const file = await open(path, "r");
  try {
    const key = Buffer.from('"rate_limits"');
    let position = (await file.stat()).size;
    let lineEnding = position;
    let candidate = false;
    let next = null;
    while (position > 0) {
      const size = Math.min(position, 64 * 1024);
      position -= size;
      const blocked = Buffer.allocUnsafe(size);
      const { bytesRead } = await file.read(blocked, 0, size, position);
      let last = bytesRead;
      while (last > 0) {
        const separator = blocked.lastIndexOf(10, last - 1);
        const component = blocked.subarray(separator + 1, last);
        // Re-read only lines that contain a quota key. Retain the start of the next block to detect keys split across blocks.
        candidate ||= component.includes(key) || Boolean(next &&
          Buffer.concat([component.subarray(-(key.length - 1)), next]).includes(key));
        const press = position + separator + 1;
        if (separator >= 0 || position === 0) {
          if (candidate) {
            const result = await quotaRow(file, press, lineEnding);
            if (result?.state === "ok") return result;
          }
          lineEnding = press - 1;
          candidate = false;
          next = null;
        } else {
          next = Buffer.from(component.subarray(0, key.length - 1));
        }
        last = separator;
      }
    }
    return null;
  } finally {
    await file.close();
  }
}

async function readCodex() {
  const folder = join(process.env.CODEX_HOME || join(homedir(), ".codex"), "sessions");
  let readError;
  for (const { path } of await dateFiles(folder)) {
    try {
      const result = await readQuotaFromEnd(path);
      if (result) return result;
    } catch (error) {
      if (error.code !== "ENOENT") readError = error;
    }
  }
  if (readError) throw readError;
  return quotaResult("codex", "no-data");
}

async function readAgy() {
  const settingsData = { timeout: 15_000, killSignal: "SIGKILL", windowsHide: true, shell: false };
  const args = ["usage", "--json"];
  const missing = () => quotaResult("agy", "no-data", "Antigravity command not found.");
  let result;
  try {
    result = await runCommand("agy", args, settingsData);
  } catch (error) {
    const windows = process.platform === "win32";
    if (error.code !== "ENOENT" && !(windows && error.code === "EINVAL")) throw error;
    if (!windows) return missing();

    let path;
    try {
      const { stdout } = await runCommand("where.exe", ["agy"], { ...settingsData, timeout: 2000 });
      path = stdout.split(/\r?\n/).map((row) => row.trim())
        .find((row) => /\.exe$/i.test(row) && win32.isAbsolute(row));
    } catch {
      return missing();
    }
    if (!path) return missing();
    try {
      result = await runCommand(path, args, settingsData);
    } catch (error) {
      if (error.code === "ENOENT") return missing();
      throw error;
    }
  }
  return parseAgy(JSON.parse(result.stdout), now);
}

async function readClaude() {
  let text;
  try {
    text = await readFile(join(homedir(), ".agent-paddock", "claude-quota.json"), "utf8");
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    return quotaResult("claude", "no-data", "Shows up after you open Claude Code once.");
  }
  return parseClaude(JSON.parse(text), now);
}

const sources = [
  ["claude", readClaude, "Could not read the Claude quota file. Reopen Claude Code."],
  ["codex", readCodex, "Could not read Codex sessions. Check access to the session folder."],
  ["agy", readAgy, "Could not read the Antigravity quota. Check the agy usage --json command."],
];
const toolList = await Promise.all(sources.map(async ([id, read, message]) => {
  try {
    return await read();
  } catch {
    return quotaResult(id, "error", message);
  }
}));

process.stdout.write(JSON.stringify({ readAt: now, toolList }) + "\n");
