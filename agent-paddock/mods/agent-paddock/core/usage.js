import { TOOLS } from "./summary.js";

export const writerCounter = () => Object.fromEntries(TOOLS.map((tool) => [tool, 0]));

/** Group today and the preceding six local calendar days by midnight, including daylight-saving transitions. */
export function completedTaskDays(tasks, now) {
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const days = Array.from({ length: 7 }, (_, i) => {
    const day = new Date(today);
    day.setDate(day.getDate() + i - 6);
    return { time: +day, counts: writerCounter(), other: 0, total: 0 };
  });
  for (const { task } of tasks) {
    const completedAt = task.completedAt ?? task.changedAt;
    if (task.stage !== "done" || !Number.isFinite(completedAt) || completedAt > now) continue;
    const day = days.find((g, i) => g.time <= completedAt && completedAt < (days[i + 1]?.time ?? Infinity));
    if (!day) continue;
    const tool = task.writer?.tool;
    if (TOOLS.includes(tool)) day.counts[tool]++;
    else day.other++;
    day.total++;
  }
  return days;
}
