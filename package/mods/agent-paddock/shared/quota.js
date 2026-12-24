import { t } from "../core/language.js";
import { exec, appHome, checking, window } from "herdr";

let nodeLookup;

async function findNode() {
  const errorMessage = t("Node.js not found. Install Node.js or add it to PATH.");
  const platform = window()?.platform;
  try {
    const args = platform === "windows" ? ["--version"] : ["-p", "process.execPath"];
    const result = await exec("node", args, { timeout: 5000 });
    if (result.code === 0 && platform === "windows") return "node";
    if (result.code === 0 && result.stdout.startsWith("/")) return result.stdout.trimEnd();
  } catch {
    // A GUI launch may omit PATH entries from the login shell.
  }

  if (platform !== "windows") {
    // Load tools initialized by an interactive login shell, such as nvm.
    // Shell integrations can emit invisible characters before the marker.
    const code = 'node -p \'"__paddock_node__" + process.execPath\'';
    const findShell = platform === "macos"
      ? 'dscl . -read "/Users/$(id -un)" UserShell | cut -d " " -f 2-'
      : 'getent passwd "$(id -u)" | cut -d : -f 7';
    const shell = 'login_shell=$SHELL\n[ -n "$login_shell" ] || login_shell=$(' + findShell + ')\nexec "${login_shell:-/bin/sh}" -lic "$1"';
    try {
      const result = await exec("/bin/sh", ["-c", shell, "agent-paddock", code], {
        timeout: 15_000,
      });
      const path = [...result.stdout.matchAll(/__paddock_node__(\/[^\r\n]*)/g)].at(-1)?.[1];
      if (result.code === 0 && path) return path;
    } catch {
      // Handle an unavailable shell or Node binary.
    }
  }
  throw new Error(errorMessage);
}

export async function runNode(scriptLabel, args = [], { cwd } = {}) {
  if (checking()) return { code: 0, stdout: "", stderr: "" };
  nodeLookup ??= findNode().catch((error) => {
    nodeLookup = undefined;
    throw error;
  });
  const node = await nodeLookup;
  const script = appHome() + "/mods/agent-paddock/tools/" + scriptLabel;
  const timeout = scriptLabel === "quota.mjs" ? 20_000 : 30_000;
  return exec(node, [script, ...args], { cwd, timeout });
}

export async function readQuota() {
  if (checking()) return { readAt: null, toolList: [] };
  const result = await runNode("quota.mjs");
  if (result.code !== 0) throw new Error(t("The quota command failed. Check the Agent Paddock installation."));
  try {
    return JSON.parse(result.stdout);
  } catch {
    throw new Error(t("The quota command returned invalid data. Check the Agent Paddock installation."));
  }
}
