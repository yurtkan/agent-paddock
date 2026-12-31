// Compute overview rows, agent groups, usage shares and Git summaries.
import { t } from "./language.js";
import { duration } from "./duration.js";

export const TOOLS = ["claude", "codex", "agy"];
export const STATES = ["blocked", "working", "done", "idle"];

export function programTool(program) {
  const name = program?.key ?? "";
  if (name.startsWith("claude")) return "claude";
  if (name.startsWith("codex")) return "codex";
  return name === "agy" || name.startsWith("antigravity") ? "agy" : null;
}

export const openTasks = (records) => records.filter((k) => k.task.stage !== "done");

/** Include panes and child terminals once per address. A child inherits the space of its nearest ancestor with a pane. */
export function allAgents(agentList, terminalList, panes) {
  const record = new Map(terminalList.map((colors) => [colors.address, colors]));
  const list = new Map(agentList.map((a) => [a.address, { ...a, parent: record.get(a.address)?.parent, open: a.address }]));
  const native = new Map([...panes, ...agentList.map((a) => [a.address, a.space])]);
  for (const colors of terminalList) {
    if (colors.state !== "live" || !colors.status || list.has(colors.address)) continue;
    let open = colors.address;
    for (const seen = new Set(); open && !native.has(open) && !seen.has(open); open = record.get(open)?.parent) seen.add(open);
    if (!native.has(open)) continue;
    list.set(colors.address, {
      address: colors.address, status: colors.status, program: colors.program, space: native.get(open),
      since: colors.status_ms ?? null, pane_name: colors.name, parent: colors.parent, open,
    });
  }
  return [...list.values()];
}

/** Use the project's space IDs to determine agent membership. */
export const inProject = (agent, spaceList) => Boolean(spaceList?.includes(agent.space));

/** Collect task questions and blocked agents without a corresponding question. */
export function pendingList(records, agentList, projectSpaces) {
  const questions = records.filter((k) => k.task.question).sort((a, b) => a.task.question.time - b.task.question.time);
  const asker = (agent) => questions.some((k) =>
    (k.task.question.agent ?? k.task.writerAgent) === agent.address && inProject(agent, projectSpaces.get(k.path)));
  return [
    ...questions.map((k) => ({ kind: "question", ...k })),
    ...agentList.filter((a) => a.status === "blocked" && !asker(a)).map((agent) => ({ kind: "agent", agent })),
  ];
}

/** Use only agents in the task's project. The manager is the parent of the writer, or the reviewer if the writer is absent. */
export function schemaRows(records, agentList, projectSpaces) {
  return openTasks(records).map(({ path, task }) => {
    const find = (address) => (address
      ? agentList.find((a) => a.address === address && inProject(a, projectSpaces.get(path))) ?? null : null);
    const writer = find(task.writerAgent);
    const reviewer = find(task.reviewerAgent);
    return { path, task, writer, reviewer, manager: find(writer?.parent) ?? find(reviewer?.parent) };
  });
}

export const waiting = (ms) => (Math.round(ms / 60_000) < 1 ? t("just now") : t("waiting {duration}", { duration: duration(ms) }));

/** Build the tool-by-state table. Include an Other row only for unknown programs. */
export function agentTable(agentList) {
  const row = (tool) => ({ tool, cells: Object.fromEntries(STATES.map((d) => [d, []])) });
  const rows = new Map([...TOOLS, "other"].map((a) => [a, row(a)]));
  for (const agent of agentList) {
    const cells = rows.get(programTool(agent.program) ?? "other").cells;
    (cells[agent.status] ?? cells.idle).push(agent);
  }
  return [...rows.values()].filter((s) => s.tool !== "other" || STATES.some((d) => s.cells[d].length));
}

/** Return agents that do not appear in the flow diagram. */
export function unlinkedAgents(rows, agentList) {
  const linked = new Set(rows.flatMap((s) => [s.writer, s.reviewer, s.manager]).map((a) => a?.address));
  return agentList.filter((a) => !linked.has(a.address));
}

/** Count open tasks by writer tool when one has been selected. */
export function writerDistribution(records) {
  const isOpen = openTasks(records);
  const counts = TOOLS.map((tool) => [tool, isOpen.filter((k) => k.task.writer?.tool === tool).length]);
  const total = counts.reduce((colors, [, number]) => colors + number, 0);
  return counts.filter(([, number]) => number).map(([tool, number]) => ({ tool, number, ratio: number / total }));
}

// Limit Git status to the project and exclude .herdr.
export const GIT_STATE = ["status", "--porcelain", "-b", "--untracked-files=all", "--", ".", ":(exclude).herdr"];
export const GIT_LOG = ["log", "-1", "--format=%ct%x09%s", "--", "."];
export const noCommits = (state) => /^## (No commits yet|Initial commit) on /.test(state);

/** Missing Git or repository hides the row. An error value displays the Git failure. */
export const gitError = (text, code) =>
  (code === 127 || /not a git repository|os error 2\b|command not found|program not found/i.test(text) ? null : { error: true });

/** Check for .git in this directory or an ancestor. An unreadable directory entry also establishes that it exists. */
export async function hasRepository(path, read) {
  const exists = (p) => read(p).then((text) => text !== null, () => true);
  let folder = path.replace(/[\\/]+$/, "");
  while (folder) {
    if (await exists(`${folder}/.git/HEAD`) || await exists(`${folder}/.git`)) return true;
    folder = folder.slice(0, Math.max(0, folder.lastIndexOf("/"), folder.lastIndexOf("\\"))).replace(/[\\/]+$/, "");
  }
  return false;
}

/** Set the locale for predictable Git output. Git for Windows ships without translations. */
export const gitCommand = (platform, args) => (platform === "windows"
  ? ["git", args] : ["env", ["LC_ALL=C", "LANGUAGE=C", "git", ...args]]);

/** Drop projects from the cache after any pending command finishes. */
export function clearGit(cache, paths) {
  for (const [path, record] of cache) if (!paths.includes(path) && !record.loading) cache.delete(path);
}

/** Parse porcelain status and the latest commit timestamp and subject. */
export function parseGit(state, log) {
  const rows = state.split(/\r?\n/).filter(Boolean);
  const press = rows.find((s) => s.startsWith("## "))?.slice(3) ?? "";
  const branch = press.startsWith("HEAD (") ? null
    : press.replace(/^(No commits yet on|Initial commit on) /, "").split("...")[0] || null;
  const [seconds, ...message] = log.trim().split("\t");
  return {
    branch,
    changedItem: rows.filter((s) => !s.startsWith("## ")).length,
    commit: message.length ? { time: Number(seconds) * 1000, message: message.join("\t") } : null,
  };
}
