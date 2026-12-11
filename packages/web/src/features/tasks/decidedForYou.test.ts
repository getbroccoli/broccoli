import { expect, it } from "vitest";

import { decidedForYou } from "./decidedForYou";
import type { TaskRow } from "./taskText";

it("lists a decision the viewer asked for in the last week", () => {
  const task = decision("task-1", "2026-12-10T09:00:00.000Z");

  expect(decidedForYou([task], asker.id, now)).toEqual([
    { task, entry: "Mia Park approved: Buy a bike", comment: "Over budget for this quarter." },
  ]);
});

it("leaves out a decision made more than a week ago", () => {
  const task = decision("task-1", "2026-12-03T09:00:00.000Z");

  expect(decidedForYou([task], asker.id, now)).toEqual([]);
});

it("leaves out a decision on a task someone else asked for", () => {
  const task = decision("task-1", "2026-12-10T09:00:00.000Z", { askedBy: assignee });

  expect(decidedForYou([task], asker.id, now)).toEqual([]);
});

it("leaves out a done task whose run gave no outcome", () => {
  const task = decision("task-1", "2026-12-10T09:00:00.000Z", {
    processRun: run(null),
  });

  expect(decidedForYou([task], asker.id, now)).toEqual([]);
});

it("lists the newest decision first", () => {
  const older = decision("task-1", "2026-12-08T09:00:00.000Z");
  const newer = decision("task-2", "2026-12-10T09:00:00.000Z");

  expect(decidedForYou([older, newer], asker.id, now).map(({ task }) => task.id)).toEqual([
    "task-2",
    "task-1",
  ]);
});

it("lists at most five decisions", () => {
  const tasks = [1, 2, 3, 4, 5, 6].map((day) =>
    decision(`task-${day}`, `2026-12-0${day + 4}T09:00:00.000Z`),
  );

  expect(decidedForYou(tasks, asker.id, now)).toHaveLength(5);
});

const now = new Date("2026-12-11T12:00:00.000Z");

const assignee = { id: "assignee", firstName: "Mia", lastName: "Park", avatarUrl: null };
const asker = { id: "asker", firstName: "Sam", lastName: "Lee", avatarUrl: null };

function decision(id: string, decidedAt: string, overrides: Partial<TaskRow> = {}): TaskRow {
  return {
    id,
    type: "PROCESS_STEP_TO_DO",
    status: "DONE",
    title: "Buy a bike",
    description: null,
    dueDate: null,
    createdAt: "2026-12-01T09:00:00.000Z",
    doneAt: decidedAt,
    doneBy: assignee,
    cancelledAt: null,
    cancelReason: null,
    resultForm: null,
    result: { code: "approved", label: "Approve", comment: null },
    processRun: run(decidedAt),
    assignee,
    askedBy: asker,
    subject: null,
    ...overrides,
  };
}

function run(decidedAt: string | null): NonNullable<TaskRow["processRun"]> {
  return {
    processName: "Manager approval",
    status: "FINISHED",
    endedAt: decidedAt,
    doneSteps: 1,
    totalSteps: 1,
    decidesOutcome: true,
    outcome:
      decidedAt === null
        ? null
        : {
            code: "approved",
            label: "Approved",
            comment: "Over budget for this quarter.",
            decidedAt,
            decidedBy: assignee,
          },
  };
}
