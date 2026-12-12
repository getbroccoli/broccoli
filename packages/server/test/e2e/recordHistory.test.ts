import { sql } from "drizzle-orm";
import { recordsHandle, TestEnv } from "@getbroccoli/api/testing";
import { exampleMigrations, exampleModule, itemRecordType } from "@getbroccoli/module-example";
import { seedItem } from "@getbroccoli/module-example/testing";
import { onTestFinished } from "vitest";

import { databaseFor, expect, OWNER, test, testTransactor } from "#test/support";

test("returns visible manager references and their hidden flags through record history", async ({
  env,
}) => {
  const { browser } = await env.signInAsOwner();
  const employee = await env.seed.employee();
  const previousManager = await env.seed.employee({ firstName: "Robin", lastName: "Reed" });
  const nextManager = await env.seed.employee({ firstName: "Taylor", lastName: "Brook" });
  await env.seed.manager(employee.id, previousManager.id);
  const updated = await browser.graphql(
    `mutation UpdateEmployee($input: EmployeeUpdateInput!) {
      employees { update(input: $input) {
        employee { id }
        error { __typename ... on Error { message } }
      } }
    }`,
    { input: { id: employee.id, managerId: nextManager.id } },
  );
  expect(await updated.json()).toEqual({
    data: { employees: { update: { employee: { id: employee.id }, error: null } } },
  });

  const response = await browser.graphql(
    `query RecordHistory($id: ID!) {
      recordHistory(recordType: "EMPLOYEE", recordId: $id) {
        edges { node { changes { field oldValue newValue oldLabel newLabel oldHidden newHidden } } }
      }
    }`,
    { id: employee.id },
  );

  expect(await response.json()).toEqual({
    data: {
      recordHistory: {
        edges: [
          {
            node: {
              changes: [
                {
                  field: "manager",
                  oldValue: previousManager.id,
                  newValue: nextManager.id,
                  oldLabel: "Robin Reed",
                  newLabel: "Taylor Brook",
                  oldHidden: false,
                  newHidden: false,
                },
              ],
            },
          },
        ],
      },
    },
  });
});

test("round-trips an owned module cause and its label", async () => {
  const env = await TestEnv.start({ modules: [historyExample] });
  onTestFinished(() => env.stop());
  const { browser } = await env.signInAsOwner();
  const orm = databaseFor(env);
  const id = await seedItem(orm, { reference: "I-1" });
  await testTransactor(orm)((tx) =>
    recordsHandle(orm, { "acme.example.Item": itemRecordType(orm) })
      .trusted(tx)
      .appendHistory(OWNER, {
        recordType: "acme.example.Item",
        operation: "UPDATED",
        cause: { kind: "acme.example.submitted" },
        records: [
          { recordId: id, changes: [{ field: "reference", oldValue: "I-0", newValue: "I-1" }] },
        ],
      }),
  );

  const response = await browser.graphql(causeHistory, { type: "acme.example.Item", id });

  expect(await response.json()).toMatchObject({
    data: {
      recordHistory: {
        edges: [
          {
            node: {
              cause: {
                kind: "UNKNOWN",
                key: "acme.example.submitted",
                label: "Submitted for approval",
              },
            },
          },
        ],
      },
    },
  });
});

test("reads a legacy cause outside the enum without breaking History", async ({ env }) => {
  const { browser } = await env.signInAsOwner();
  const orm = databaseFor(env);
  const employee = await env.seed.employee();
  const records = recordsHandle(orm);
  const append = (oldValue: string, newValue: string) =>
    testTransactor(orm)((tx) =>
      records.trusted(tx).appendHistory(OWNER, {
        recordType: "employee",
        operation: "UPDATED",
        cause: { kind: "EDITED_DIRECTLY" },
        records: [{ recordId: employee.id, changes: [{ field: "firstName", oldValue, newValue }] }],
      }),
    );
  const [legacy] = await append("Anne", "Hannah");
  await orm.execute(
    sql`update record_history set cause_kind = 'legacy_issues_change' where id = ${legacy!.id}`,
  );
  await append("Hannah", employee.firstName);

  const response = await browser.graphql(causeHistory, { type: "EMPLOYEE", id: employee.id });

  expect(await response.json()).toEqual({
    data: {
      recordHistory: {
        edges: [
          { node: { cause: { kind: "EDITED_DIRECTLY", key: "EDITED_DIRECTLY", label: null } } },
          { node: { cause: { kind: "UNKNOWN", key: "LEGACY_ISSUES_CHANGE", label: null } } },
        ],
      },
    },
  });
});

const causeHistory = `query($type: String!, $id: ID!) {
  recordHistory(recordType: $type, recordId: $id) { edges { node { cause { kind key label } } } }
}`;

const historyExample = {
  migrations: exampleMigrations,
  definition: {
    ...exampleModule,
    create: (dependencies: Parameters<typeof exampleModule.create>[0]) => ({
      ...exampleModule.create(dependencies),
      historyCauses: { "acme.example.submitted": "Submitted for approval" },
    }),
  },
};
