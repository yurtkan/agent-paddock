import { tIn } from "./language.js";
const SESSION = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export function sessionArgv(argv, tool) {
  const options = {
    claude: /^(?:--session-id|--resume|--continue|-r|-c)(?:=|$)/,
    codex: /^(?:resume|--last)(?:=|$)/,
    agy: /^(?:--resume|--continue|--conversation|-r|-c)(?:=|$)/,
  };
  return argv.slice(1).some((arg) => options[tool]?.test(arg));
}

export function resumeArgv(argv, tool, identity) {
  if (typeof identity !== "string" || !SESSION.test(identity)) return null;
  if (tool === "claude") return [...argv, "--resume", identity];
  if (tool === "codex") return [argv[0], "resume", ...argv.slice(1), identity];
  if (tool === "agy") return [...argv, "--conversation", identity];
  return null;
}

export function resumeRoles(task, live) {
  if (task.stage === "done") return [];
  return ["writer", "reviewer"].filter((role) =>
    task[role] && task[`${role}Agent`] && !live(task[`${role}Agent`]));
}

// Summarize the board in the project's agent language.
export function boardState(task, board, language) {
  const rows = [
    tIn(language, "Stage: {stage}", { stage: task.stage }),
    task.previousStage && tIn(language, "Stage before the question: {stage}", { stage: task.previousStage }),
    ...task.criteria.map((o) => `- [${o.completed ? "x" : " "}] ${o.name}`),
    ...task.dependsOn.map((number) => {
      const g = board.tasks.find((x) => x.number === number);
      return tIn(language, "Dependency T-{number}: {name} ({stage})", { number, name: g.name, stage: g.stage });
    }),
    task.question && tIn(language, "Open question: {question}", { question: task.question.text }),
    task.question?.options.length && tIn(language, "Options: {options}", { options: task.question.options.join(", ") }),
  ];
  return `${tIn(language, "Latest state on the board:")}\n${rows.filter(Boolean).join("\n")}`;
}

export function sessionRecord(task, role) {
  const record = task[`${role}Session`];
  return record?.address === task[`${role}Agent`] && record?.tool === task[role]?.tool &&
    typeof record?.identity === "string" && SESSION.test(record.identity) ? record.identity : null;
}

export const sessionValid = (identity) => typeof identity === "string" && SESSION.test(identity);
