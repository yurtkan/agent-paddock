import { t } from "./language.js";
const stages = ["plan", "in-progress", "review", "waiting", "done"];
const toolList = ["claude", "codex", "agy"];
const editable = ["name", "writer", "reviewer", "dependsOn", "criteria"];

const object = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const fullText = (value) => typeof value === "string" && value.trim().length > 0;
const nonnegativeInteger = (value) => Number.isSafeInteger(value) && value >= 0;
const taskNumber = (value) => nonnegativeInteger(value) && value > 0;
const tool = (value) => value === null ||
  (object(value) && toolList.includes(value.tool) && fullText(value.model));

function validate(condition, message) {
  if (!condition) throw new Error(message);
}

function validateQuestion(question) {
  validate(object(question) && fullText(question.text) && Array.isArray(question.options) &&
    Array.from(question.options).every(fullText) && nonnegativeInteger(question.time) &&
    // Older records may omit the agent and description.
    (question.description === undefined || fullText(question.description)) &&
    (question.approval === undefined || typeof question.approval === "boolean") &&
    (question.agent === undefined || question.agent === null || fullText(question.agent)), t("Invalid question"));
}

function validateFields(task) {
  validate(fullText(task.name), t("Task title cannot be empty"));
  validate([...task.name].length <= 120, t("Task title can be at most 120 characters"));
  validate(tool(task.writer), t("Invalid writer tool or model"));
  validate(tool(task.reviewer), t("Invalid reviewer tool or model"));
  validate(Array.isArray(task.dependsOn) && Array.from(task.dependsOn).every(taskNumber) &&
    new Set(task.dependsOn).size === task.dependsOn.length, t("Invalid task dependencies"));
  validate(Array.isArray(task.criteria) && Array.from(task.criteria).every((criteria) =>
    object(criteria) && fullText(criteria.name) && typeof criteria.completed === "boolean"),
  t("Invalid task criteria"));
}

function validateDependencies(tasks) {
  const remaining = new Map(tasks.map((task) => [task.number, task.dependsOn.length]));
  const successors = new Map(tasks.map((task) => [task.number, []]));
  const ready = [];
  for (const task of tasks) {
    if (task.dependsOn.length === 0) ready.push(task.number);
    for (const number of task.dependsOn) {
      validate(number !== task.number, t("A task cannot depend on itself"));
      validate(remaining.has(number), t("T-{number} not found", { number }));
      successors.get(number).push(task.number);
    }
  }
  for (let i = 0; i < ready.length; i++) {
    for (const number of successors.get(ready[i])) {
      const count = remaining.get(number) - 1;
      remaining.set(number, count);
      if (count === 0) ready.push(number);
    }
  }
  validate(ready.length === tasks.length, t("Task dependencies cannot form a cycle"));
}

export function emptyBoard() {
  return { version: 1, lastNumber: 0, tasks: [] };
}

export function parse(text) {
  let board;
  try {
    board = JSON.parse(typeof text === "string" ? text.replace(/^\uFEFF/, "") : text);
  } catch {
    throw new Error(t("The board file contains invalid JSON"));
  }

  validate(object(board), t("Invalid board object"));
  validate(board.version === 1, t("Unsupported board version"));
  validate(nonnegativeInteger(board.lastNumber) && Array.isArray(board.tasks), t("Invalid board fields"));
  const numbers = new Set();
  for (const task of board.tasks) {
    validate(object(task) && taskNumber(task.number) && task.number <= board.lastNumber &&
      !numbers.has(task.number), t("Invalid or duplicate task number"));
    numbers.add(task.number);
    validateFields(task);
    validate(stages.includes(task.stage), t("Invalid task stage"));
    validate([task.writerAgent, task.reviewerAgent].every((address) =>
      address === null || fullText(address)), t("Invalid agent address"));
    validate(nonnegativeInteger(task.createdAt) && nonnegativeInteger(task.changedAt) &&
      (task.completedAt === undefined || nonnegativeInteger(task.completedAt)), t("Invalid task time"));
    if (task.question === null) {
      validate(task.previousStage === null ||
        (task.stage === "waiting" && stages.includes(task.previousStage)),
      t("Invalid previous stage for a task without a question"));
    } else {
      validateQuestion(task.question);
      validate(task.stage !== "done" && stages.includes(task.previousStage),
        t("Invalid stage for a task with a question"));
    }
  }
  validateDependencies(board.tasks);
  return board;
}

export function write(board) {
  return JSON.stringify(board, null, 2) + "\n";
}

function find(board, number) {
  const task = board.tasks.find((task) => task.number === number);
  validate(task, t("T-{number} not found", { number }));
  return task;
}

function update(board, task, now) {
  validate(nonnegativeInteger(now), t("Invalid task time"));
  return {
    ...board,
    tasks: board.tasks.map((previous) => {
      if (previous.number !== task.number) return previous;
      const next = { ...task, changedAt: now };
      if (next.stage === "done") {
        next.completedAt = previous.stage === "done" ? previous.completedAt ?? previous.changedAt : now;
      } else {
        delete next.completedAt;
      }
      return next;
    }),
  };
}

function allowStage(board, task, stage) {
  validate(stages.includes(stage), t("Invalid task stage"));
  if (task.stage === "done" && stage !== "done") {
    const linked = board.tasks.find((other) =>
      other.stage !== "plan" && other.dependsOn.includes(task.number));
    if (linked) throw new Error(t("Move T-{number} to Plan first", { number: linked.number }));
  }
  if (stage === "plan") return;
  for (const number of task.dependsOn) {
    validate(find(board, number).stage === "done", t("T-{number} must finish first", { number }));
  }
}

export function add(board, { name, writer = null, reviewer = null, dependsOn = [], criteria = [] }, now) {
  const number = board.lastNumber + 1;
  validate(taskNumber(number), t("Could not create a new task number"));
  validate(nonnegativeInteger(now), t("Invalid task time"));
  const task = {
    number, name, stage: "plan", writer, reviewer, writerAgent: null, reviewerAgent: null,
    dependsOn, criteria, question: null, previousStage: null, createdAt: now, changedAt: now,
  };
  validateFields(task);
  const tasks = [...board.tasks, task];
  validateDependencies(tasks);
  return { ...board, lastNumber: number, tasks };
}

export function move(board, number, stage, now) {
  const task = find(board, number);
  allowStage(board, task, stage);
  const next = { ...task, stage };
  if (stage !== "waiting") {
    next.question = null;
    next.previousStage = null;
  } else if (task.stage !== "waiting") {
    next.previousStage = task.stage;
  }
  return update(board, next, now);
}

export function edit(board, number, fields, now) {
  const task = { ...find(board, number) };
  validate(object(fields), t("Invalid task fields to edit"));
  for (const [space, value] of Object.entries(fields)) {
    validate(editable.includes(space), t("This task field cannot be edited"));
    task[space] = value;
  }
  validateFields(task);
  const result = update(board, task, now);
  if (Object.hasOwn(fields, "dependsOn")) {
    validateDependencies(result.tasks);
    allowStage(result, task, task.stage);
  }
  return result;
}

export function remove(board, number) {
  find(board, number);
  const linked = board.tasks.find((task) => task.dependsOn.includes(number));
  validate(!linked, linked && t("T-{linked} depends on T-{number}", { linked: linked.number, number }));
  return { ...board, tasks: board.tasks.filter((task) => task.number !== number) };
}

export function link(board, number, role, address, now) {
  validate(role === "writer" || role === "reviewer", t("Invalid agent role"));
  validate(fullText(address), t("Invalid agent address"));
  const task = { ...find(board, number) };
  if (task[`${role}Agent`] !== address) delete task[`${role}Session`];
  task[`${role}Agent`] = address;
  return update(board, task, now);
}

export function markCriterion(board, number, order, name, completed, now) {
  const task = find(board, number);
  validate(task.criteria[order]?.name === name, t("The criteria changed. Try again."));
  return edit(board, number, { criteria: task.criteria.map((o, i) => (i === order ? { ...o, completed } : o)) }, now);
}

/** Replace the writer. A null writer keeps the tool, and a null address unlinks the agent. */
export function handoff(board, number, writer, address, now) {
  const next = writer ? edit(board, number, { writer }, now) : board;
  return address === null ? unlink(next, number, "writer", now) : link(next, number, "writer", address, now);
}

/** Remove the answered question only if it is still current. */
export function answerQuestion(board, number, time, text, now) {
  const { question } = find(board, number);
  return question?.time === time && question.text === text ? reply(board, number, now) : board;
}

export function unlink(board, number, role, now) {
  validate(role === "writer" || role === "reviewer", t("Invalid agent role"));
  const task = { ...find(board, number), [`${role}Agent`]: null };
  delete task[`${role}Session`];
  return update(board, task, now);
}

export function ask(board, number, text, options, now, agent, description, approval) {
  const task = find(board, number);
  const question = { text, options, time: now, ...(agent !== undefined && { agent }), ...(description !== undefined && { description }),
    approval: Boolean(approval) };
  validateQuestion(question);
  allowStage(board, task, "waiting");
  return update(board, {
    ...task, stage: "waiting", question, previousStage: task.previousStage ?? task.stage,
  }, now);
}

export function reply(board, number, now) {
  const task = find(board, number);
  validate(task.question !== null, t("The task has no open question"));
  allowStage(board, task, task.previousStage);
  return update(board, { ...task, stage: task.previousStage, question: null, previousStage: null }, now);
}

export function pastEntries() {
  return [];
}

export function push(steps, board) {
  return [...steps.slice(-9), board];
}

export function undoLast(steps) {
  return { pastEntries: steps.slice(0, -1), board: steps.at(-1) ?? null };
}
