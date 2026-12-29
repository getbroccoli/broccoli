import { expect, test } from "vitest";
import { parseCalendarDate } from "@getbroccoli/sdk/dates";

import { TASK_OVERDUE_TEMPLATE } from "./taskOverdue.email";

test("says what is overdue, since when, and links to the task", () => {
  const email = TASK_OVERDUE_TEMPLATE.render({
    taskId: "t1",
    title: "Get the laptop back",
    dueDate: parseCalendarDate("2026-11-20")!,
    recipientEmail: "sam@example.com",
    linkOrigin: "https://broccoli.example.com",
    companyName: "Acme Corp",
  });

  expect(email.subject).toBe("Overdue: Get the laptop back");
  expect(email.blocks).toEqual(
    expect.arrayContaining([
      { type: "paragraph", text: "This was due Fri 20 Nov and is still open." },
      expect.objectContaining({ link: "https://broccoli.example.com/tasks/t1" }),
    ]),
  );
});
