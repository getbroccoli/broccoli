import type { Jobs } from "@getbroccoli/sdk/jobs";
import { pino } from "pino";

import { calendarDate, createJobRunner, expect, notificationFlow, test } from "#test/support";

test("delivers only the notification whose transaction commits", async ({
  databaseUrl,
  orm,
  seed,
  transact,
}) => {
  const { id: employeeId } = await seed.employee();
  const task = await seed.task({ assigneeEmployeeId: employeeId });
  const record = { recordType: "task", recordId: task.id };
  const notice = { recipientEmployeeId: employeeId, byEmployeeId: null, emailTemplateKey, record };
  const runner = createJobRunner(databaseUrl, pino({ level: "silent" }));
  const { notifications, sendJob } = notificationFlow(orm, { today, jobs: runner.queue });
  const delivered: Jobs["notifications.send"][] = [];
  try {
    await runner.start([
      {
        "notifications.send": {
          ...sendJob,
          run: (payload) => {
            delivered.push(payload);
            return Promise.resolve();
          },
        },
      },
    ]);
    const rollback = new Error("Roll back");
    await expect(
      transact(async (tx) => {
        await notifications.trusted(tx).notify({ ...notice, key: "rolled-back" });
        throw rollback;
      }),
    ).rejects.toBe(rollback);
    const outcome = await transact((tx) =>
      notifications.trusted(tx).notify({ ...notice, key: "committed" }),
    );

    expect(outcome).toBe("queued");
    await expect
      .poll(() => delivered, { timeout: 5_000 })
      .toContainEqual({
        recipient: { employeeId },
        emailTemplateKey,
        record,
        key: "committed",
      });
  } finally {
    await runner.stop();
  }
  expect(delivered).toHaveLength(1);
});

test.for(["recipient_made_the_change", "no_recipient_for_step"] as const)(
  "returns %s and queues nothing",
  async (expected, { orm, seed, transact }) => {
    const { id } = await seed.employee();
    const task = await seed.task({ assigneeEmployeeId: id });
    const { notifications, queuedJobs } = notificationFlow(orm, { today });

    const outcome = await transact((tx) =>
      notifications.trusted(tx).notify({
        recipientEmployeeId: expected === "recipient_made_the_change" ? id : null,
        byEmployeeId: id,
        emailTemplateKey,
        record: { recordType: "task", recordId: task.id },
        key: "notify",
      }),
    );

    expect(outcome).toBe(expected);
    expect(queuedJobs).toEqual([]);
  },
);

const today = () => calendarDate("2026-11-12");
const emailTemplateKey = "tasks.task_assigned";
