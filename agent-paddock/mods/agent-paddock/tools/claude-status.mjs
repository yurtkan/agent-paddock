import { randomUUID } from "node:crypto";
import { mkdir, open, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";

const windows = [["five_hour", "5 h"], ["seven_day", "Week"]];

function writePercent(value) {
  return Number.isFinite(value) ? Math.round(Math.max(0, Math.min(100, value))) + "%" : "—";
}

async function acquireLock(path) {
  for (let attempt = 0; attempt < 25; attempt++) {
    try {
      return await open(path, "wx", 0o600);
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
    }
    try {
      const lock = await stat(path);
      if (Date.now() - lock.mtimeMs > 30_000) await rm(path, { force: true });
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
    await wait(20);
  }
  return null;
}

async function readPreviousQuota(file) {
  try {
    return JSON.parse(await readFile(file, "utf8"))?.rate_limits;
  } catch (error) {
    if (error instanceof SyntaxError || error.code === "ENOENT") return null;
    throw error;
  }
}

async function writeQuota(rateLimits) {
  const folder = join(homedir(), ".agent-paddock");
  const file = join(folder, "claude-quota.json");
  const temporary = join(folder, ".claude-quota-" + randomUUID() + ".tmp");
  const lockPath = file + ".lock";
  await mkdir(folder, { recursive: true, mode: 0o700 });
  const lock = await acquireLock(lockPath);
  if (!lock) return;
  try {
    const savedQuota = await readPreviousQuota(file);
    const merged = {};
    let hasNewData = false;
    for (const [space] of windows) {
      const previous = savedQuota?.[space];
      const next = rateLimits[space];
      if (Number.isFinite(previous?.used_percentage) && Number.isFinite(previous?.resets_at)) {
        merged[space] = { used_percentage: previous.used_percentage, resets_at: previous.resets_at };
      }
      if (!next || (merged[space] && (
        next.resets_at < previous.resets_at ||
        (next.resets_at === previous.resets_at && next.used_percentage < previous.used_percentage)
      ))) continue;
      merged[space] = next;
      hasNewData = true;
    }
    if (!hasNewData) return;
    await writeFile(temporary, JSON.stringify({ dataTime: Date.now(), rate_limits: merged }) + "\n", {
      flag: "wx",
      mode: 0o600,
    });
    await rename(temporary, file);
  } finally {
    await lock.close();
    try {
      await rm(lockPath, { force: true });
    } finally {
      await rm(temporary, { force: true });
    }
  }
}

let row = "Claude · Context —";
try {
  const components = [];
  for await (const component of process.stdin) components.push(component);
  const data = JSON.parse(Buffer.concat(components).toString("utf8"));
  const name = data?.model?.display_name;
  const model = typeof name === "string" ? name.replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, " ").trim().slice(0, 60) : "";
  row = (model || "Claude") + " · Context " + writePercent(data?.context_window?.used_percentage);

  const rateLimits = {};
  for (const [space, label] of windows) {
    const quota = data?.rate_limits?.[space];
    if (!Number.isFinite(quota?.used_percentage)) continue;
    row += " · " + label + " " + writePercent(quota.used_percentage);
    if (Number.isFinite(quota.resets_at)) {
      rateLimits[space] = { used_percentage: quota.used_percentage, resets_at: quota.resets_at };
    }
  }
  if (Object.keys(rateLimits).length) await writeQuota(rateLimits);
} catch {
  // Keep the status line available if quota caching fails.
}
process.stdout.write(row + "\n");
