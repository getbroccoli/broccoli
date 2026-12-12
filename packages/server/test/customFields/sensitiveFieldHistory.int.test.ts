import { queryCounter } from "@getbroccoli/sdk/testing";
import { actingAs } from "@getbroccoli/api/testing";
import {
  ADMIN,
  adminWith,
  expect,
  readSelf,
  salary,
  salaryRead,
  salaryServices,
  signedIn,
  test,
} from "#test/support";

test.for(["built-in admin", "named reader", "self", "manager acting as self"] as const)(
  "applies salary visibility to history for the %s",
  async (who, { orm, seed }) => {
    const { id } = await seed.employee();
    const manager = await seed.employee();
    await seed.manager(id, manager.id);
    const { employees, writer, records } = await salaryServices(orm);
    await employees.updateEmployee(writer, { id, fields: [{ ...salary, valueJson: 50000 }] });
    await employees.updateEmployee(writer, { id, fields: [salary], changeReason: "Annual review" });
    const actor = signedIn(orm, { employeeId: manager.id, profiles: ["EMPLOYEE"] });
    const ctx = {
      "built-in admin": ADMIN,
      "named reader": adminWith(orm, salaryRead),
      self: signedIn(orm, { employeeId: id, grants: [readSelf] }),
      "manager acting as self": actingAs(orm, { actor, employeeId: id }),
    }[who];

    const page = await records.readHistory(ctx, "employee", id, { first: 1 });

    const shown = who === "named reader" || who === "self";
    expect(page.edges).toMatchObject([
      {
        node: {
          reason: shown ? "Annual review" : null,
          changes: [
            {
              field: "fields.example.salary",
              ...(shown
                ? {
                    oldHidden: false,
                    newHidden: false,
                    oldValue: "50000",
                    newValue: String(salary.valueJson),
                  }
                : {
                    oldHidden: true,
                    newHidden: true,
                    oldValue: null,
                    newValue: null,
                    oldLabel: null,
                    newLabel: null,
                  }),
            },
          ],
        },
      },
    ]);
  },
);

test("changingAnyOf finds a salary edit only when the reader can see it", async ({ orm, seed }) => {
  const { id } = await seed.employee();
  const { reader, employees, writer } = await salaryServices(orm);
  const { historyLine } = await employees.updateEmployee(writer, { id, fields: [salary] });
  const filter = { changingAnyOf: ["fields.example.salary"] };

  expect((await reader.readHistory(ADMIN, "employee", id, filter)).edges).toEqual([]);
  const page = await reader.readHistory(adminWith(orm, salaryRead), "employee", id, filter);
  expect(page.edges.map(({ node }) => node.id)).toEqual([historyLine!.id]);
});

test.for([
  { name: "its current value", valueJson: salary.valueJson },
  { name: "null", valueJson: null },
])(
  "guards a job title reason when the editor resends salary as $name",
  async ({ valueJson }, { orm, seed }) => {
    const { id } = await seed.employee({ jobTitle: "Engineer" });
    const colleague = await seed.employee();
    const ctx = signedIn(orm, { employeeId: colleague.id, profiles: ["EMPLOYEE"] });
    const { employees, writer, records } = await salaryServices(orm);
    if (valueJson !== null) await employees.updateEmployee(writer, { id, fields: [salary] });
    await employees.updateEmployee(writer, {
      id,
      jobTitle: "Lead",
      fields: [{ fieldId: salary.fieldId, valueJson }],
      changeReason: "Annual review",
    });

    const granted = await records.readHistory(writer, "employee", id, { first: 1 });
    const restricted = await records.readHistory(ctx, "employee", id, { first: 1 });

    const changes = [{ field: "jobTitle", oldValue: "Engineer", newValue: "Lead" }];
    expect(granted.edges).toMatchObject([{ node: { changes, reason: "Annual review" } }]);
    expect(restricted.edges).toMatchObject([{ node: { changes, reason: null } }]);
  },
);

test("shows the job title reason when the editor leaves salary out of the update", async ({
  orm,
  seed,
}) => {
  const { id } = await seed.employee({ jobTitle: "Engineer" });
  const colleague = await seed.employee();
  const ctx = signedIn(orm, { employeeId: colleague.id, profiles: ["EMPLOYEE"] });
  const { employees, writer, records } = await salaryServices(orm);
  await employees.updateEmployee(writer, { id, fields: [salary] });
  await employees.updateEmployee(writer, { id, jobTitle: "Lead", changeReason: "Promotion" });

  const page = await records.readHistory(ctx, "employee", id, { first: 1 });

  expect(page.edges).toMatchObject([
    { node: { reason: "Promotion", changes: [{ field: "jobTitle" }] } },
  ]);
});

test("filtering by salary finds the salary change and skips a later edit that resent it unchanged", async ({
  orm,
  seed,
}) => {
  const { id } = await seed.employee();
  const { employees, writer, reader } = await salaryServices(orm);
  const saved = await employees.updateEmployee(writer, { id, fields: [salary] });
  await employees.updateEmployee(writer, {
    id,
    jobTitle: "Lead",
    fields: [salary],
    changeReason: "Annual review",
  });

  const page = await reader.readHistory(writer, "employee", id, {
    changingAnyOf: ["fields.example.salary"],
  });

  expect(page.edges.map(({ node }) => node.id)).toEqual([saved.historyLine!.id]);
});

test("filtering one's own salary history adds at most one reporting-line read for working week visibility", async ({
  orm,
  seed,
}) => {
  const { id } = await seed.employee();
  const counter = queryCounter(orm);
  const { employees, writer, reader } = await salaryServices(counter.orm);
  const { historyLine } = await employees.updateEmployee(writer, { id, fields: [salary] });
  const self = () => signedIn(counter.orm, { employeeId: id, profiles: ["EMPLOYEE"] });

  const plain = await counter.count(() => reader.readHistory(self(), "employee", id, {}));
  const filtered = await counter.count(() =>
    reader.readHistory(self(), "employee", id, { changingAnyOf: ["fields.example.salary"] }),
  );

  expect(plain.result.edges.map(({ node }) => node.id)).toEqual([historyLine!.id]);
  expect(filtered.result.edges).toEqual(plain.result.edges);
  // The filtered read also decides the person's working week, one reporting-line read for the request.
  expect(filtered.queries).toBeLessThanOrEqual(plain.queries + 1);
});
