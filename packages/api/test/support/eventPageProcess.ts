import { sql, type Orm } from "@broccoli/sdk/db";
import type { PublishedEvent } from "@broccoli/sdk/events";
import { z } from "zod";
import { SYSTEM } from "./testSecurityContext";
import { screenRunPerson, screenRunProcess } from "./screenRunActions";
import { taskService } from "./services";
import { testTransactor } from "./testTransactor";
import type { TestSeed } from "./testSeed";

export async function eventPageProcess(orm: Orm, seed: TestSeed) {
  const subject = (await seed.employee()).id;
  const manager = await screenRunPerson(orm, seed);
  const actionEvents: unknown[] = [];
  const { service } = screenRunProcess(orm, manager, {
    actions: {
      "test.observe": {
        params: z.object({}),
        run: (_system, _tx, { run }) => {
          actionEvents.push(run.triggerEvent);
          return Promise.resolve();
        },
      },
    },
    processes: [
      {
        key: "review",
        trigger: { kind: "on_event", event: "example.happened" },
        subject: { recordType: "example" },
        steps: [
          {
            kind: "page",
            key: "review",
            page: "review",
            assignee: { kind: "record_employee", field: "manager" },
            results: ["done"],
          },
          {
            kind: "action",
            key: "observe",
            after: ["review"],
            action: { name: "test.observe", params: {} },
          },
        ],
      },
    ],
    triggeringEvents: {
      "example.happened": {
        recordType: "example",
        recordIds: (payload: unknown) => [z.object({ id: z.string() }).parse(payload).id],
        payloadFor: (payload: unknown) => payload,
      },
    },
  });
  let sequence = 0;
  const event = (): PublishedEvent => ({
    id: `event-${++sequence}`,
    type: "example.happened",
    payload: { id: subject },
  });
  return {
    subject,
    actionEvents,
    manager,
    service,
    tasks: taskService(orm),
    event,
    publish: async () => {
      const published = event();
      await testTransactor(orm)((tx) => service.startRunsOnEvents(SYSTEM, tx, [published]));
      return published;
    },
    openVisits: async () =>
      (
        await orm.execute<{ id: string; visit: number; task_id: string }>(sql`
      select run_id as id, visit, task_id from process_run_visits where result is null order by visit
    `)
      ).rows,
  };
}
