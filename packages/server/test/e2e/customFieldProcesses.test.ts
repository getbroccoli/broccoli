import { onTestFinished } from "vitest";
import { seedProcess } from "@broccoli/api/testing";

import {
  ADMIN,
  SYSTEM,
  accountOwner,
  accountOwnerProcess,
  calendarDate,
  connectDatabase,
  createLogger,
  exampleFieldsModule,
  exampleProcessFields,
  expect,
  notificationFlow,
  renewalTrigger,
  signInEmployee,
  test,
  TestEnv,
} from "#test/support";

test("only the Account owner sees the renewal task after an admin sets the employee's fields", async () => {
  const env = await TestEnv.start({ modules: [exampleFieldsModule()] });
  onTestFinished(() => env.stop());
  await env.seed.owner();
  const admin = await signInEmployee(env, "Avery", ["ADMIN"]);
  const owner = await signInEmployee(env, "Robin");
  const subject = await signInEmployee(env, "Morgan");
  const database = connectDatabase(env.db.url, createLogger("silent"));
  onTestFinished(() => database.close());
  const { orm } = database;
  const { recordTypes } = await exampleProcessFields(orm);
  const today = calendarDate("2026-12-03");
  const { processes } = notificationFlow(orm, { today: () => today, recordTypes });
  const { key } = await seedProcess(orm, {
    key: "renewal",
    turnedOn: false,
    definition: { ...accountOwnerProcess(), trigger: renewalTrigger },
  });
  await processes.turnOn(ADMIN, key);

  const saved = await admin.browser.graphql(
    `mutation Update($input: EmployeeUpdateInput!) {
    employees { update(input: $input) { employee { id } error { __typename } } }
  }`,
    {
      input: {
        id: subject.id,
        fields: [
          { fieldId: renewalTrigger.dateField, valueJson: "2027-01-02" },
          { fieldId: accountOwner.field, valueJson: owner.id },
        ],
      },
    },
  );
  expect(await saved.json()).toEqual({
    data: { employees: { update: { employee: { id: subject.id }, error: null } } },
  });
  await processes.startDueRuns(SYSTEM, today);

  const myTasks = "{ myTasks { needsYou { title } } }";
  expect(await (await owner.browser.graphql(myTasks)).json()).toEqual({
    data: { myTasks: { needsYou: [{ title: "Follow up" }] } },
  });
  expect(await (await subject.browser.graphql(myTasks)).json()).toEqual({
    data: { myTasks: { needsYou: [] } },
  });
});
