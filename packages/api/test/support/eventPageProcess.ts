import { sql, type Orm } from "@getbroccoli/sdk/db";
import type { PublishedEvent } from "@getbroccoli/sdk/events";
import type { ProcessActionRun } from "@getbroccoli/sdk/processes";
import { z } from "zod";
import { resultPage } from "./manualProcessFixtures";
import { SYSTEM } from "./testSecurityContext";
import { screenRunPerson, screenRunProcess } from "./screenRunActions";
import { taskService } from "./services";
import { testTransactor } from "./testTransactor";
import type { TestSeed } from "./testSeed";

export async function eventPageProcess(
  orm: Orm,
  seed: TestSeed,
  order: "page then action" | "action only" | "action then page" = "page then action",
) {
  const subject = (await seed.employee()).id;
  const manager = await screenRunPerson(orm, seed);
  const actionRuns: ProcessActionRun[] = [];
  function steps(results: string[]) {
    const observe = {
      kind: "action",
      key: "observe",
      action: { name: "test.observe", params: {} },
    } as const;
    const review = {
      kind: "page",
      key: "review",
      page: "review",
      assignee: { kind: "record_employee", field: "manager" },
      results,
    } as const;
    switch (order) {
      case "action only":
        return [observe];
      case "action then page":
        return [observe, { ...review, after: ["observe"] }];
      case "page then action":
        return [review, { ...observe, after: ["review"] }];
    }
  }
  const build = (results: string[]) =>
    screenRunProcess(orm, manager, {
      pages: [resultPage("review", "done")],
      actions: {
        "test.observe": {
          params: z.object({}),
          run: (_system, _tx, { run }) => {
            actionRuns.push(run);
            return Promise.resolve();
          },
        },
      },
      processes: [
        {
          key: "review",
          trigger: { kind: "on_event", event: "example.happened" },
          subject: { recordType: "example" },
          steps: steps(results),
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
  const { service } = build(["done"]);
  let sequence = 0;
  const event = (): PublishedEvent => ({
    id: `event-${++sequence}`,
    type: "example.happened",
    payload: { id: subject },
  });
  return {
    subject,
    actionRuns,
    build,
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
