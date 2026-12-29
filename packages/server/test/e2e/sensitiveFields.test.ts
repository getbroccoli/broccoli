import { onTestFinished } from "vitest";
import type { ModuleGrant } from "@getbroccoli/sdk/security";

import {
  type Browser,
  EXAMPLE_FIELDS,
  EXAMPLE_GRANTS,
  EXAMPLE_SALARY,
  SALARY_READ_SELF,
  exampleFieldsModule,
  expect,
  optionalModules,
  signInEmployee,
  test,
  TestEnv,
} from "#test/support";

test("a module grant lets an admin save salary and read it in the employee's fields and history", async () => {
  const env = await startWithSalary(EXAMPLE_GRANTS);
  const { browser } = await signInEmployee(env, "Avery", ["ADMIN"]);
  const { id } = await env.seed.employee();
  await saveSalary(browser, id);

  const response = await browser.graphql(
    `query Salary($id: ID!) {
    employee(id: $id) {
      fields { field { id } valueJson }
      history { edges { node { reason changes { field oldHidden newHidden newValue newLabel } } } }
    }
  }`,
    { id },
  );

  expect(await response.json()).toMatchObject({
    data: {
      employee: {
        fields: salaryFields,
        history: {
          edges: [
            {
              node: {
                reason: "Annual review",
                changes: [
                  {
                    field: "fields.example.salary",
                    oldHidden: false,
                    newHidden: false,
                    newValue: "60000",
                    newLabel: null,
                  },
                ],
              },
            },
          ],
        },
      },
    },
  });
});

test("an employee reads their own saved salary while their colleague's fields omit salary", async () => {
  const env = await startWithSalary(EXAMPLE_GRANTS);
  const admin = await signInEmployee(env, "Avery", ["ADMIN"]);
  const self = await signInEmployee(env, "Kit");
  const colleague = await env.seed.employee();
  await saveSalary(admin.browser, self.id);
  await saveSalary(admin.browser, colleague.id);

  const response = await self.browser.graphql(
    `query Salaries($self: ID!, $peer: ID!) {
    self: employee(id: $self) { fields { field { id } valueJson } }
    peer: employee(id: $peer) { fields { field { id } } }
  }`,
    { self: self.id, peer: colleague.id },
  );

  expect(await response.json()).toMatchObject({
    data: {
      self: { fields: salaryFields },
      peer: { fields: ordinaryFields },
    },
  });
});

test("a report's self grant shows salary in their own session and hides it while their manager acts as them", async () => {
  const env = await startWithSalary([EXAMPLE_GRANTS[0]!, SALARY_READ_SELF]);
  const admin = await signInEmployee(env, "Avery", ["ADMIN"]);
  const manager = await signInEmployee(env, "Robin");
  const report = await signInEmployee(env, "Kit");
  await env.seed.manager(report.id, manager.id);
  await saveSalary(admin.browser, report.id);

  const own = await report.browser.graphql(`{
    me { employee {
      fields { field { id } valueJson }
      history { edges { node { changes { field newValue newHidden } } } }
    } }
  }`);
  expect(await own.json()).toMatchObject({
    data: {
      me: {
        employee: {
          fields: salaryFields,
          history: {
            edges: [
              {
                node: {
                  changes: [
                    { field: "fields.example.salary", newValue: "60000", newHidden: false },
                  ],
                },
              },
            ],
          },
        },
      },
    },
  });

  const acting = await manager.browser.post("/api/auth/act-as", { employeeId: report.id });
  expect(acting.status).toBe(200);
  const visibility = await manager.browser.graphql(`{
    me { actingAs { id } employee {
      fields { field { id } }
      history { edges { node { changes { field oldHidden newHidden } } } }
    } }
  }`);
  expect(await visibility.json()).toEqual({
    data: {
      me: {
        actingAs: { id: report.id },
        employee: {
          fields: ordinaryFields,
          history: {
            edges: [
              {
                node: {
                  changes: [{ field: "fields.example.salary", oldHidden: true, newHidden: true }],
                },
              },
            ],
          },
        },
      },
    },
  });
});

test("a manager acting as a report reads the report's own reports' salary through the module grant", async () => {
  const env = await startWithSalary([EXAMPLE_GRANTS[0]!, EXAMPLE_GRANTS[1]!]);
  const admin = await signInEmployee(env, "Avery", ["ADMIN"]);
  const manager = await signInEmployee(env, "Robin");
  const lead = await signInEmployee(env, "Kit");
  const member = await signInEmployee(env, "Sam");
  await env.seed.manager(lead.id, manager.id);
  await env.seed.manager(member.id, lead.id);
  await saveSalary(admin.browser, lead.id);
  await saveSalary(admin.browser, member.id);

  const acting = await manager.browser.post("/api/auth/act-as", { employeeId: lead.id });
  expect(acting.status).toBe(200);
  const fields = await manager.browser.graphql(
    `query Fields($member: ID!) {
      me { employee { fields { field { id } } } }
      member: employee(id: $member) { fields { field { id } valueJson } }
    }`,
    { member: member.id },
  );
  expect(await fields.json()).toEqual({
    data: { me: { employee: { fields: ordinaryFields } }, member: { fields: salaryFields } },
  });
});

test("without module grants an admin sees ordinary fields and gets a field-specific FORBIDDEN for salary", async () => {
  const env = await startWithSalary([]);
  const { browser } = await signInEmployee(env, "Avery", ["ADMIN"]);
  const { id } = await env.seed.employee();

  const read = await browser.graphql(
    `query Fields($id: ID!) {
    employee(id: $id) { fields { field { id } } }
  }`,
    { id },
  );
  expect(await read.json()).toEqual({ data: { employee: { fields: ordinaryFields } } });

  const response = await browser.graphql(updateSalary, { input: { id, fields: [salaryInput] } });
  expect(await response.json()).toMatchObject({
    errors: [
      {
        path: ["employees", "update"],
        message: "You cannot change some of these fields.",
        extensions: {
          code: "FORBIDDEN",
          fieldErrors: [{ field: EXAMPLE_SALARY.id, code: "not_allowed" }],
        },
      },
    ],
  });
});

const ordinaryFields = EXAMPLE_FIELDS.filter(({ on }) => on === "Employee").map(({ id }) => ({
  field: { id },
}));
const salaryInput = { fieldId: EXAMPLE_SALARY.id, valueJson: 60000 };
const salaryFields = [
  ...ordinaryFields.map(({ field }) => ({ field, valueJson: null })),
  { field: { id: EXAMPLE_SALARY.id }, valueJson: salaryInput.valueJson },
];
const updateSalary = `mutation Update($input: EmployeeUpdateInput!) {
  employees { update(input: $input) { employee { id } error { __typename } } }
}`;

async function saveSalary(browser: Browser, id: string) {
  const response = await browser.graphql(updateSalary, {
    input: { id, fields: [salaryInput], changeReason: "Annual review" },
  });
  expect(await response.json()).toEqual({
    data: { employees: { update: { employee: { id }, error: null } } },
  });
}

async function startWithSalary(grants: ModuleGrant[]) {
  const env = await TestEnv.start({
    modules: [
      ...optionalModules({ timeOff: true, expenses: false }),
      exampleFieldsModule([...EXAMPLE_FIELDS, EXAMPLE_SALARY], grants),
    ],
  });
  onTestFinished(() => env.stop());
  await env.seed.owner();
  return env;
}
