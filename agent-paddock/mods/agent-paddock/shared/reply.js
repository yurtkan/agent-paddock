// Remove a board question only after delivering the reply to its associated agent. Never send it to a shell.
import { t } from "../core/language.js";
import { randomUUID } from "crypto";
import { agents, hc, panes, setShared, shared, spaces, terminals } from "herdr";
import { agentTerminal } from "../core/child-terminals.js";
import { programTool, inProject, allAgents } from "../core/summary.js";
import { readBoard } from "./board.js";
import { findProject, localSpaces } from "./project.js";

// Track delivered replies that still need a board update.
const SENT = "agent-paddock.sent";

// Respect hc send's refusal while an agent is at a permission prompt.
export const PERMISSION_WAIT = "The agent is waiting at a permission prompt. Answer in the terminal.";

// Only the lock owner can release it. Expire abandoned locks after an app exit.
const LOCK = "agent-paddock.replyLock";
const LOCK_DURATION = 90_000;
// The send timeout must end before the lock expires.
const SUBMISSION_LIMIT = 30_000;

// Track timed-out sends that need a warning or an explicit retry.
const UNKNOWN = "agent-paddock.replyUnknown";
const writeUnknown = (key, state) => {
  const { [key]: _, ...remaining } = shared(UNKNOWN) ?? {};
  setShared(UNKNOWN, state ? { ...remaining, [key]: state } : remaining);
};

/** Include child agents without panes. Use the first ancestor with a pane to determine their space. */
export function allLocalAgents() {
  const tabs = new Map(spaces().flatMap((s) => s.tabs.map((colors) => [colors.id, s.id])));
  const paneTabs = new Map(panes().filter((p) => p.terminal && tabs.has(p.tab)).map((p) => [p.terminal, tabs.get(p.tab)]));
  const local = new Set(localSpaces().map((s) => s.id));
  return allAgents(agents(), terminals(), paneTabs).filter((a) => local.has(a.space));
}

// Read liveness from terminals() and prefer names reported by agents().
const record = (colors) => agents().find((a) => a.address === colors.address)
  ?? { address: colors.address, status: colors.status, program: colors.program, pane_name: colors.name };

export function findAgent(address) {
  const colors = address && terminals().find((x) => x.address === address);
  return agentTerminal(colors) ? record(colors) : null;
}

/** Include child agents in the project's live agents. */
export const projectAgentTerminals = (path) =>
  allLocalAgents().filter((a) => inProject(a, findProject(path)?.spaceList) && findAgent(a.address));

/** Require the address to belong to this project. The record includes the terminal to open. */
export const projectAgent = (path, address) =>
  (address && projectAgentTerminals(path).find((a) => a.address === address)) || null;

export function linkedAgentState(path, address) {
  if (!findAgent(address)) return null;
  return projectAgent(path, address) ? "project" : "another";
}

function isTargetValid(address, path, task) {
  const tool = programTool(projectAgent(path, address)?.program);
  return Boolean(tool) && (tool === task.writer?.tool || tool === task.reviewer?.tool);
}

/** Require a current question and check the observed agent address before sending. Serialize sends per question. Return the address and board step after delivery. */
export async function replyQuestion(cx, access, path, task, text, expected) {
  const key = JSON.stringify([path, task.number, task.question.time]);
  // Acquire the lock before the first await.
  if (Date.now() - (shared(LOCK)?.[key]?.time ?? -Infinity) < LOCK_DURATION) throw new Error(t("A reply to this question is already being sent."));
  const owner = randomUUID();
  setShared(LOCK, { ...shared(LOCK), [key]: { owner, time: Date.now() } });
  try {
    return await send(cx, access, path, task, text, key, expected);
  } finally {
    const { [key]: holder, ...remaining } = shared(LOCK) ?? {};
    if (holder?.owner === owner) setShared(LOCK, remaining);
  }
}

async function send(cx, access, path, task, text, key, expected) {
  const { time, text: questionText } = task.question;
  // Re-read the board immediately before delivery.
  const current = (await readBoard(path))?.tasks.find((g) => g.number === task.number);
  if (current?.question?.time !== time || current.question.text !== questionText) throw new Error(t("The question changed. Read the new one and reply."));

  let address = shared(SENT)?.[key];
  if (!address) {
    address = current.question.agent ?? current.writerAgent ?? null;
    if (expected !== undefined && address !== expected) throw new Error(t("The task moved to another agent. The reply was not sent."));
    if (shared(UNKNOWN)?.[key] === "warn") {
      writeUnknown(key, "send");
      throw new Error(t("The reply may have been sent. Click again to send anyway."));
    }
    if (!isTargetValid(address, path, current)) throw new Error(t("The agent is no longer open. The reply was not sent."));
    if (projectAgent(path, address).status === "blocked") throw new Error(t(PERMISSION_WAIT));
    // Terminate options before a reply that could start with a dash.
    const result = await Promise.race([hc(["send", "--", address, text]), cx.sleep(SUBMISSION_LIMIT).then(() => null)]);
    if (!result) {
      writeUnknown(key, "warn");
      throw new Error(t("The reply may have been sent, check the terminal."));
    }
    // Exit code 9 means a permission prompt blocked delivery.
    if (result.code === 9) throw new Error(t(PERMISSION_WAIT));
    if (result.code !== 0) {
      throw new Error(t("Could not send the reply ({reason}). Check the agent and try again.", { reason: result.stderr.trim() || `hc ${result.code}` }));
    }
    setShared(SENT, { ...shared(SENT), [key]: address });
    writeUnknown(key, null);
  }

  let step;
  try {
    step = await access.change(cx, path, { name: "answerQuestion", args: [task.number, time, questionText] });
  } catch (e) {
    throw new Error(`${t("The reply was sent but the board was not saved. Retrying only saves the board.")} ${e?.message ?? e}`);
  }
  const { [key]: _, ...remaining } = shared(SENT) ?? {};
  setShared(SENT, remaining);
  return { address, step };
}
