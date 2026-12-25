import { sql } from "@getbroccoli/sdk/db";
import { PERMISSION_PROFILES } from "@getbroccoli/sdk/security";

import {
  actingAs,
  addDocuments,
  createRecordHistoryService,
  documentCategoryService,
  documentReaders,
  EMPLOYEE,
  expect,
  hrHolder,
  readProfileDefinitions,
  test,
  VISA_CATEGORY_ID,
  VISA_CATEGORY_KEY,
} from "#test/support";

/** The seeded employee document category keys, in their seeded order. */
const EMPLOYEE_DOCUMENT_CATEGORIES = [
  "contract",
  "right_to_work",
  "identity",
  "payslips",
  "fit_notes",
  "certificates",
  "performance_review",
  "disciplinary",
  "other",
];

test("lets a profile holding only documents.MANAGE_CATEGORIES add a category with a custom key at the end of its kind", async ({
  orm,
  seed,
}) => {
  const hr = await hrHolder(orm, seed);
  const categories = documentCategoryService(orm, () => VISA_CATEGORY_ID);

  const created = await categories.create(hr, {
    name: " Visa letters ",
    kind: "EMPLOYEE_DOCUMENTS",
  });

  expect(created).toMatchObject({
    key: VISA_CATEGORY_KEY,
    name: "Visa letters",
    kind: "EMPLOYEE_DOCUMENTS",
    sensitive: false,
    documentCount: 0,
  });
  expect(employeeKeys(await categories.listSettings(hr))).toEqual([
    ...EMPLOYEE_DOCUMENT_CATEGORIES,
    VISA_CATEGORY_KEY,
  ]);
});

test("refuses a name another category has, ignoring case and outer spaces", async ({
  orm,
  seed,
}) => {
  const hr = await hrHolder(orm, seed);
  const categories = documentCategoryService(orm);
  const before = await categories.listSettings(hr);

  await expect(
    categories.create(hr, { name: " payslips ", kind: "COMPANY_DOCUMENTS" }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "name", code: "taken" }],
  });
  await expect(categories.rename(hr, { key: "other", name: "CONTRACT" })).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "name", code: "taken" }],
  });

  expect(await categories.listSettings(hr)).toEqual(before);
});

test("renames a category and keeps its key and kind", async ({ orm, seed }) => {
  const hr = await hrHolder(orm, seed);
  const categories = documentCategoryService(orm);

  const renamed = await categories.rename(hr, { key: "payslips", name: "Pay statements" });

  expect(renamed).toMatchObject({
    key: "payslips",
    name: "Pay statements",
    kind: "EMPLOYEE_DOCUMENTS",
  });
  expect((await categories.listSettings(hr)).find(({ key }) => key === "payslips")).toMatchObject({
    name: "Pay statements",
    kind: "EMPLOYEE_DOCUMENTS",
  });
});

test("moves Visa letters above Payslips", async ({ orm, seed }) => {
  const hr = await hrHolder(orm, seed);
  const categories = documentCategoryService(orm, () => VISA_CATEGORY_ID);
  await categories.create(hr, { name: "Visa letters", kind: "EMPLOYEE_DOCUMENTS" });
  const order = ["contract", "right_to_work", "identity", VISA_CATEGORY_KEY, "payslips"].concat(
    EMPLOYEE_DOCUMENT_CATEGORIES.slice(4),
  );

  const reordered = await categories.reorder(hr, { kind: "EMPLOYEE_DOCUMENTS", keys: order });

  expect(reordered.map(({ key }) => key)).toEqual(order);
  expect(employeeKeys(await categories.listSettings(hr))).toEqual(order);
});

test("refuses an order that leaves out or adds a category", async ({ orm, seed }) => {
  const hr = await hrHolder(orm, seed);
  const categories = documentCategoryService(orm);
  const changed = { code: "CONFLICT", message: "The categories changed. Reload and try again." };

  await expect(
    categories.reorder(hr, {
      kind: "EMPLOYEE_DOCUMENTS",
      keys: EMPLOYEE_DOCUMENT_CATEGORIES.slice(1),
    }),
  ).rejects.toMatchObject(changed);
  await expect(
    categories.reorder(hr, {
      kind: "EMPLOYEE_DOCUMENTS",
      keys: [...EMPLOYEE_DOCUMENT_CATEGORIES, "policies"],
    }),
  ).rejects.toMatchObject(changed);

  expect(employeeKeys(await categories.listSettings(hr))).toEqual(EMPLOYEE_DOCUMENT_CATEGORIES);
});

test("refuses to delete a category holding a document in any status", async ({ orm, seed }) => {
  const hr = await hrHolder(orm, seed);
  const { ana, admin } = await documentReaders(orm, seed);
  const ids = await addDocuments(orm, admin, ana, ["contract"]);
  await orm.execute(sql`update documents set status = 'REJECTED' where id = ${ids.contract}`);
  const categories = documentCategoryService(orm);

  await expect(categories.delete(hr, "contract")).rejects.toMatchObject({
    code: "CONFLICT",
    message: "Delete or move this category’s documents first.",
  });

  expect(employeeKeys(await categories.listSettings(hr))).toContain("contract");
});

test("deletes an empty seeded category", async ({ orm, seed }) => {
  const hr = await hrHolder(orm, seed);
  const categories = documentCategoryService(orm);

  expect(await categories.delete(hr, "disciplinary")).toBe("disciplinary");

  expect(employeeKeys(await categories.listSettings(hr))).not.toContain("disciplinary");
});

test("refuses a key no category has", async ({ orm, seed }) => {
  const hr = await hrHolder(orm, seed);
  const categories = documentCategoryService(orm);
  const notFound = { code: "NOT_FOUND", message: "No document category has this key." };

  await expect(categories.rename(hr, { key: "custom.gone", name: "Gone" })).rejects.toMatchObject(
    notFound,
  );
  await expect(
    categories.setSensitive(hr, { key: "custom.gone", sensitive: true }),
  ).rejects.toMatchObject(notFound);
  await expect(categories.delete(hr, "custom.gone")).rejects.toMatchObject(notFound);
});

test("refuses every read and change to a caller without the operation", async ({ orm, seed }) => {
  const hr = await hrHolder(orm, seed);
  const categories = documentCategoryService(orm);
  const before = await categories.listSettings(hr);

  for (const attempt of everyMember(categories)) {
    await expect(attempt(EMPLOYEE)).rejects.toMatchObject({ code: "FORBIDDEN" });
  }

  expect(await categories.listSettings(hr)).toEqual(before);
});

test("refuses every change while acting as someone who holds the operation", async ({
  orm,
  seed,
}) => {
  const hr = await hrHolder(orm, seed);
  const { chris, admin } = await documentReaders(orm, seed);
  const acting = actingAs(orm, {
    actor: admin,
    employeeId: chris,
    profiles: hr.user!.permissionProfiles,
    definitions: await readProfileDefinitions(orm, PERMISSION_PROFILES),
  });
  const categories = documentCategoryService(orm);
  const before = await categories.listSettings(hr);

  for (const attempt of everyMember(categories)) {
    await expect(attempt(acting)).rejects.toMatchObject({
      code: "FORBIDDEN",
      message: "Stop acting as someone else to do this.",
    });
  }

  expect(await categories.listSettings(hr)).toEqual(before);
});

test("lists each category's document count and who reaches it", async ({ orm, seed }) => {
  const hr = await hrHolder(orm, seed);
  const { ana, ben, admin } = await documentReaders(orm, seed);
  await addDocuments(orm, admin, ana, ["contract"]);
  await addDocuments(orm, admin, ben, ["contract"]);

  const listed = await documentCategoryService(orm).listSettings(hr);

  expect(listed.find(({ key }) => key === "contract")).toMatchObject({
    name: "Contract",
    sensitive: false,
    documentCount: 2,
    reachedBy: [
      { profileKey: "EMPLOYEE", profileLabel: "Employee", scopes: ["self"] },
      { profileKey: "ADMIN", profileLabel: "Admin", scopes: ["all"] },
    ],
  });
  expect(listed.find(({ key }) => key === "right_to_work")).toMatchObject({
    sensitive: true,
    documentCount: 0,
    reachedBy: [{ profileKey: "ADMIN", profileLabel: "Admin", scopes: ["all"] }],
  });
  expect(listed.find(({ key }) => key === "handbook")).toMatchObject({
    kind: "COMPANY_DOCUMENTS",
  });
});

type Categories = ReturnType<typeof documentCategoryService>;
type Setting = Awaited<ReturnType<Categories["listSettings"]>>[number];
type Caller = Parameters<Categories["listSettings"]>[0];

/** One call of each service member, every one valid for a holder of the operation. */
function everyMember(categories: Categories): ((ctx: Caller) => Promise<unknown>)[] {
  return [
    (ctx) => categories.listSettings(ctx),
    (ctx) => categories.create(ctx, { name: "Visa letters", kind: "EMPLOYEE_DOCUMENTS" }),
    (ctx) => categories.rename(ctx, { key: "payslips", name: "Pay statements" }),
    (ctx) =>
      categories.reorder(ctx, {
        kind: "EMPLOYEE_DOCUMENTS",
        keys: [...EMPLOYEE_DOCUMENT_CATEGORIES].reverse(),
      }),
    (ctx) => categories.setSensitive(ctx, { key: "disciplinary", sensitive: true }),
    (ctx) => categories.listLosingNewSensitive(ctx),
    (ctx) => categories.delete(ctx, "disciplinary"),
  ];
}

function employeeKeys(settings: readonly Setting[]) {
  return settings.filter(({ kind }) => kind === "EMPLOYEE_DOCUMENTS").map(({ key }) => key);
}

test("keeps a category's history, so open tabs learn of its changes", async ({ orm, seed }) => {
  const hr = await hrHolder(orm, seed);
  const categories = documentCategoryService(orm, () => VISA_CATEGORY_ID);

  await categories.create(hr, { name: "Visa letters", kind: "EMPLOYEE_DOCUMENTS" });
  await categories.rename(hr, { key: VISA_CATEGORY_KEY, name: "Visas" });
  await categories.setSensitive(hr, {
    key: VISA_CATEGORY_KEY,
    sensitive: true,
    confirmedLosingProfileKeys: ["ADMIN"],
  });
  await categories.reorder(hr, {
    kind: "EMPLOYEE_DOCUMENTS",
    keys: [VISA_CATEGORY_KEY, ...EMPLOYEE_DOCUMENT_CATEGORIES],
  });
  await categories.delete(hr, VISA_CATEGORY_KEY);

  const history = createRecordHistoryService();
  const { edges } = await history.read(orm, "document_category", VISA_CATEGORY_KEY, {});
  expect(edges.map(({ node }) => [node.operation, node.changes])).toEqual([
    ["DELETED", [{ field: "name", oldValue: "Visas", newValue: null }]],
    ["UPDATED", [{ field: "position", oldValue: "10", newValue: "1" }]],
    ["UPDATED", [{ field: "sensitive", oldValue: "false", newValue: "true" }]],
    ["UPDATED", [{ field: "name", oldValue: "Visa letters", newValue: "Visas" }]],
    [
      "CREATED",
      [
        { field: "name", oldValue: null, newValue: "Visa letters" },
        { field: "kind", oldValue: null, newValue: "EMPLOYEE_DOCUMENTS" },
      ],
    ],
  ]);
});
