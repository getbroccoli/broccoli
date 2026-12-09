import type { Orm } from "@getbroccoli/sdk/db";

import {
  employeesHandle,
  expect,
  itemRecordType,
  seedItem,
  signedIn,
  test,
  testTransactor,
  type TestSeed,
} from "#test/support";
import { itemProblemEmail } from "./itemProblemEmail";

const date = "2026-12-04";
const context = { recipientEmail: "ben@example.com", linkOrigin: "", companyName: "Acme Corp" };

test("reads the assignee's name, the reference and the date of the item", async ({ orm, seed }) => {
  const { itemId, ben } = await problemItem(orm, seed, "I-2");

  const read = await itemProblemEmail(orm, employeesHandle(orm)).readValues(
    coordinator(orm, ben),
    itemId,
  );

  expect(read?.values).toEqual({ assigneeName: "Sam Lee", reference: "I-2", date });
});

test("renders a subject naming the assignee and the item, a link to its page and the reason", async ({
  orm,
  seed,
}) => {
  const { itemId, ben } = await problemItem(orm, seed, "I-2");
  const email = itemProblemEmail(orm, employeesHandle(orm));
  const read = await email.readValues(coordinator(orm, ben), itemId);

  const content = email.render({ ...read!.values, ...context });

  expect(content).toMatchObject({
    subject: "Sam Lee reported a problem with I-2",
    action: { label: "Open the item", path: "/items/I-2" },
    reason: "you coordinate this item",
  });
  expect(content.blocks).toEqual([
    { type: "paragraph", text: expect.stringContaining("I-2") as string },
  ]);
});

test("encodes the reference in the item's link", async ({ orm, seed }) => {
  const { itemId, ben } = await problemItem(orm, seed, "<b>x</b>");
  const email = itemProblemEmail(orm, employeesHandle(orm));
  const read = await email.readValues(coordinator(orm, ben), itemId);

  const content = email.render({ ...read!.values, ...context });

  expect(content.action?.path).toBe("/items/%3Cb%3Ex%3C%2Fb%3E");
});

test("reads nothing for a missing item", async ({ orm, seed }) => {
  const ben = await seed.employee({ firstName: "Ben" });

  const read = await itemProblemEmail(orm, employeesHandle(orm)).readValues(
    coordinator(orm, ben.id),
    "00000000-0000-4000-8000-000000000001",
  );

  expect(read).toBeNull();
});

test("offers the assignee and the coordinator to processes", async ({ orm, seed }) => {
  const { itemId, sam, ben } = await problemItem(orm, seed, "I-2");

  const employees = await testTransactor(orm)((tx) =>
    itemRecordType(orm).processes!.readEmployees!(tx, itemId, ["assignee", "coordinator"]),
  );

  expect(employees).toEqual({ assignee: sam, coordinator: ben });
});

async function problemItem(orm: Orm, seed: TestSeed, reference: string) {
  const sam = await seed.employee({ firstName: "Sam", lastName: "Lee" });
  const ben = await seed.employee({ firstName: "Ben", lastName: "Abbott" });
  const itemId = await seedItem(orm, {
    reference,
    date,
    assigneeId: sam.id,
    coordinatorId: ben.id,
  });
  return { itemId, sam: sam.id, ben: ben.id };
}

function coordinator(orm: Orm, employeeId: string) {
  return signedIn(orm, {
    employeeId,
    grants: [
      {
        key: "acme.example.item.read.all",
        object: "acme.example.item",
        actions: ["read"],
        scope: "all",
      },
      {
        key: "employee.read.all",
        object: "employee",
        actions: ["read"],
        scope: "all",
      },
    ],
  });
}
