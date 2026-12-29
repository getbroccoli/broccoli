// @module-tag slow
import { onTestFinished } from "vitest";
import { seedProcess } from "@getbroccoli/api/testing";
import { addDays, todayInLondon } from "@getbroccoli/sdk/dates";

import {
  accountOwner,
  accountOwnerProcess,
  connectDatabase,
  createJobRunner,
  createLogger,
  exampleFieldsModule,
  expect,
  renewalTrigger,
  signInEmployee,
  test,
  TestEnv,
  testTransactor,
} from "#test/support";

test("only the Account owner sees the renewal task after an admin sets the employee's fields", async () => {
  const env = await TestEnv.start({ modules: [exampleFieldsModule()] });
  onTestFinished(() => env.stop());
  await env.seed.owner();
  const admin = await signInEmployee(env, "Avery", ["ADMIN"]);
  const owner = await signInEmployee(env, "Robin");
  const subject = await signInEmployee(env, "Morgan");
  const logger = createLogger("silent");
  const database = connectDatabase(env.db.url, logger);
  onTestFinished(() => database.close());
  const { orm } = database;
  await seedProcess(orm, {
    key: "renewal",
    definition: { ...accountOwnerProcess(), trigger: renewalTrigger },
  });
  const jobs = createJobRunner(env.db.url, logger);
  onTestFinished(() => jobs.stop());
  await jobs.start([]);

  const saved = await admin.browser.graphql(
    `mutation Update($input: EmployeeUpdateInput!) {
    employees { update(input: $input) { employee { id } error { __typename } } }
  }`,
    {
      input: {
        id: subject.id,
        fields: [
          { fieldId: renewalTrigger.dateField, valueJson: addDays(todayInLondon(), 30) },
          { fieldId: accountOwner.field, valueJson: owner.id },
        ],
      },
    },
  );
  expect(await saved.json()).toEqual({
    data: { employees: { update: { employee: { id: subject.id }, error: null } } },
  });
  await testTransactor(orm)((tx) => jobs.queue.send(tx, "processes.startDueRuns", {}));

  const myTasks = "{ myTasks { needsYou { title } } }";
  await expect
    .poll(async () => (await owner.browser.graphql(myTasks)).json(), { timeout: 20_000 })
    .toEqual({
      data: { myTasks: { needsYou: [{ title: "Follow up" }] } },
    });
  expect(await (await subject.browser.graphql(myTasks)).json()).toEqual({
    data: { myTasks: { needsYou: [] } },
  });
});
