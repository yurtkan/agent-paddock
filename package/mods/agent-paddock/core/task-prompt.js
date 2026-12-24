// Build instructions for an agent starting or resuming a task.
// Use the project's agent language.
import { boardState } from "./resume.js";
import { tIn } from "./language.js";

/** Pass a quoted board command and preserve the user's instructions verbatim. */
export function taskText({ language, command, path, task, role, resume, board, resumed, toSave, instructions }) {
  return [
    tIn(language, "Task T-{number}: {name}", { number: task.number, name: task.name }),
    task.criteria.length ? `${tIn(language, "Acceptance criteria:")}\n${task.criteria.map((o) => `- ${o.name}`).join("\n")}` : "",
    tIn(language, "Project folder: {path}", { path }),
    tIn(language, "Board command: {command} <command>", { command }),
    tIn(language, "Rules:"),
    tIn(language, "- When you start: {command}", { command: `${command} link ${task.number} ${role}` }),
    tIn(language, "- If you know your session ID for certain, record it after linking: {command}",
      { command: `${command} session ${task.number} ${role} ${toSave ?? tIn(language, "<session-id>")}` }),
    !resume && role === "writer" ? tIn(language, "- Then: {command}", { command: `${command} move ${task.number} in-progress` }) : "",
    resume && task.question ? tIn(language, "- If the pending question is yours, record it again from your own terminal if needed.") : "",
    tIn(language, "- If you need to ask a question: {command} (then wait for the reply)", { command:
      `${command} ask ${task.number} "${tIn(language, "question")}" --description "${tIn(language, "short reason")}" --option "${tIn(language, "Yes")}" --option "${tIn(language, "No")}"` }),
    role === "writer" ? tIn(language, "- When the work is done: {command}", { command: `${command} move ${task.number} review` }) : "",
    role === "reviewer" ? tIn(language, "- If the review passes, ask for approval: {command}", { command:
      `${command} ask ${task.number} "${tIn(language, "Do you approve?")}" --approval --option "${tIn(language, "Approve")}" --option "${tIn(language, "Send back")}"` }) : "",
    tIn(language, "- Do not edit board.json by hand."),
    resume && !resumed ? boardState(task, board, language) : "",
    instructions ? `${tIn(language, "Project instructions:")}\n${instructions}` : "",
  ].filter(Boolean).join("\n");
}
