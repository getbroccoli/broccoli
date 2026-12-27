import { calendarDate, expect, signedIn, test } from "#test/support";

import { taskEmailTemplates } from "./taskEmailTemplates";

test("the requester email names a readable untitled rejection by its position", async ({
  orm,
  seed,
}) => {
  const requester = await seed.employee();
  const assignee = await seed.employee();
  const recipient = signedIn(orm, { employeeId: requester.id, profiles: ["EMPLOYEE"] });
  const task = await seed.task({
    type: "process_step_to_do",
    status: "done",
    askedByEmployeeId: requester.id,
    assigneeEmployeeId: assignee.id,
    doneByEmployeeId: assignee.id,
    doneAt: new Date("2026-12-01T12:00:00Z"),
    resultForm: { kind: "items" },
    result: { code: "partly_approved", comment: null },
  });
  const items = [
    {
      position: 2,
      readable: true,
      title: null,
      recordType: null,
      recordId: null,
      descriptionMarkdown: null,
      openPage: null,
      code: "rejected",
      comment: "No receipt",
      notes: [],
    },
    {
      position: 3,
      readable: false,
      title: null,
      recordType: null,
      recordId: null,
      descriptionMarkdown: null,
      openPage: null,
      code: null,
      comment: null,
      notes: [],
    },
  ];
  const templates = taskEmailTemplates({
    orm,
    readEmployeeNames: () =>
      Promise.resolve(new Map([[assignee.id, `${assignee.firstName} ${assignee.lastName}`]])),
    readOutcomeLabels: () => Promise.resolve(new Map()),
    readRecipientSecurity: () => Promise.resolve(recipient),
    readTaskDecisionItems: (_ctx, _ids, read) => {
      expect(read).toBe("REJECTED_TITLES_FOR_EMAIL");
      return Promise.resolve(
        new Map([[task.id, { approvedCount: 2, totalCount: 3, requireRejectReason: true, items }]]),
      );
    },
  });

  const email = await templates["tasks.task_done"].readValues(task.id, requester.id);

  expect(email?.values).toMatchObject({
    result: "Partly approved: 2 of 3",
    details: ["Item 2: No receipt"],
  });
});

test.for([
  { status: "to_do" as const, reminded: true },
  { status: "cancelled" as const, reminded: false },
])(
  "the overdue email is sent for a task that is $status: $reminded",
  async ({ status, reminded }, { orm, seed }) => {
    const assignee = await seed.employee();
    const task = await seed.task({
      status,
      ...(status === "cancelled" && { cancelledAt: new Date(), cancelReason: "Not needed." }),
      assigneeEmployeeId: assignee.id,
      dueDate: calendarDate("2026-11-20"),
    });
    const templates = taskEmailTemplates({
      orm,
      readEmployeeNames: () => Promise.resolve(new Map()),
      readOutcomeLabels: () => Promise.resolve(new Map()),
    });

    const email = await templates["tasks.task_overdue"].readValues(task.id, assignee.id);

    expect(email !== null).toBe(reminded);
  },
);
