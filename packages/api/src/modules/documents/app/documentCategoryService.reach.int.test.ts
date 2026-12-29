import { PERMISSION_PROFILES } from "@getbroccoli/sdk/security";

import {
  addDocuments,
  CONTRACT_PDF,
  documentCategoryService,
  documentReaders,
  documentService,
  expect,
  hrHolder,
  readProfileDefinitions,
  signedIn,
  test,
  VISA_CATEGORY_ID,
  VISA_CATEGORY_KEY,
} from "#test/support";

test("hides a report's payslips from a broad managers profile once Payslips turns sensitive", async ({
  orm,
  seed,
}) => {
  const hr = await hrHolder(orm, seed);
  const { ana, ben, admin } = await documentReaders(orm, seed);
  const managers = await seed.permissionProfile({
    label: "Managers",
    grants: [{ object: "document", actions: ["read"], scope: "direct_reports" }],
  });
  const asBen = signedIn(orm, {
    employeeId: ben,
    profiles: ["EMPLOYEE", managers.key],
    definitions: await readProfileDefinitions(orm, PERMISSION_PROFILES),
  });
  const ids = await addDocuments(orm, admin, ana, ["payslips"]);
  const documents = documentService(orm);
  expect(listedIds(await documents.listFor(asBen, ana))).toContain(ids.payslips);

  await documentCategoryService(orm).setSensitive(hr, {
    key: "payslips",
    sensitive: true,
    confirmedLosingProfileKeys: ["ADMIN", managers.key],
  });

  expect(listedIds(await documents.listFor(asBen, ana))).not.toContain(ids.payslips);
  expect((await documents.list(asBen, {})).edges.map(({ node }) => node.id)).not.toContain(
    ids.payslips,
  );
  expect(await documents.readDownload(asBen, ids.payslips!)).toBeNull();
});

test("keeps every category within the owner's reach", async ({ orm, seed }) => {
  const hr = await hrHolder(orm, seed);
  const { ana, admin } = await documentReaders(orm, seed);
  const categories = documentCategoryService(orm, () => VISA_CATEGORY_ID);
  await categories.create(hr, { name: "Visa letters", kind: "EMPLOYEE_DOCUMENTS" });
  const ids = await addDocuments(orm, admin, ana, [VISA_CATEGORY_KEY]);
  const owner = signedIn(orm, { employeeId: null, profiles: ["EMPLOYEE", "OWNER"] });

  await categories.setSensitive(hr, {
    key: VISA_CATEGORY_KEY,
    sensitive: true,
    confirmedLosingProfileKeys: ["ADMIN"],
  });

  const documents = documentService(orm);
  expect(listedIds(await documents.listFor(owner, ana))).toContain(ids[VISA_CATEGORY_KEY]);
  expect(await documents.readDownload(owner, ids[VISA_CATEGORY_KEY]!)).toMatchObject({
    content: CONTRACT_PDF,
  });
  expect(await documents.readDownload(admin, ids[VISA_CATEGORY_KEY]!)).toBeNull();
});

test("refuses to turn a category ordinary until the caller confirms who gains it", async ({
  orm,
  seed,
}) => {
  const hr = await hrHolder(orm, seed);
  const managers = await seed.permissionProfile({
    label: "Managers",
    grants: [{ object: "document", actions: ["read"], scope: "direct_reports" }],
  });
  const categories = documentCategoryService(orm);
  await categories.setSensitive(hr, {
    key: "payslips",
    sensitive: true,
    confirmedLosingProfileKeys: ["ADMIN", managers.key],
  });
  const gaining = payslipsOf(await categories.listSettings(hr)).gainsIfOrdinary.map(
    ({ profileKey }) => profileKey,
  );
  const changed = {
    code: "CONFLICT",
    message: "Who gains this category changed. Check the list again.",
  };

  await expect(
    categories.setSensitive(hr, { key: "payslips", sensitive: false }),
  ).rejects.toMatchObject(changed);
  await expect(
    categories.setSensitive(hr, {
      key: "payslips",
      sensitive: false,
      confirmedGainingProfileKeys: ["ADMIN"],
    }),
  ).rejects.toMatchObject(changed);
  expect(payslipsOf(await categories.listSettings(hr)).sensitive).toBe(true);

  const ordinary = await categories.setSensitive(hr, {
    key: "payslips",
    sensitive: false,
    confirmedGainingProfileKeys: gaining,
  });

  expect(gaining).toEqual(["ADMIN", managers.key]);
  expect(ordinary).toMatchObject({ key: "payslips", sensitive: false, gainsIfOrdinary: [] });
});

test("refuses to turn a category sensitive until the caller confirms everyone who loses it", async ({
  orm,
  seed,
}) => {
  const hr = await hrHolder(orm, seed);
  const managers = await seed.permissionProfile({
    label: "Managers",
    grants: [{ object: "document", actions: ["read"], scope: "direct_reports" }],
  });
  const categories = documentCategoryService(orm);
  const losing = payslipsOf(await categories.listSettings(hr)).losesIfSensitive.map(
    ({ profileKey }) => profileKey,
  );

  await expect(
    categories.setSensitive(hr, {
      key: "payslips",
      sensitive: true,
      confirmedLosingProfileKeys: ["ADMIN"],
    }),
  ).rejects.toMatchObject({
    code: "CONFLICT",
    message:
      "Not confirmed yet: Managers would lose Payslips when it is sensitive. Check who loses it and confirm.",
  });
  expect(payslipsOf(await categories.listSettings(hr)).sensitive).toBe(false);

  const sensitive = await categories.setSensitive(hr, {
    key: "payslips",
    sensitive: true,
    confirmedLosingProfileKeys: losing,
  });

  expect(losing).toEqual(["ADMIN", managers.key]);
  expect(sensitive).toMatchObject({ key: "payslips", sensitive: true, losesIfSensitive: [] });
});

test("refuses a new sensitive category until the caller confirms who won't see it", async ({
  orm,
  seed,
}) => {
  const hr = await hrHolder(orm, seed);
  const categories = documentCategoryService(orm);
  const visas = { name: "Visas", kind: "EMPLOYEE_DOCUMENTS", sensitive: true } as const;

  await expect(categories.create(hr, visas)).rejects.toMatchObject({
    code: "CONFLICT",
    message:
      "Not confirmed yet: Admin would lose Visas when it is sensitive. Check who loses it and confirm.",
  });

  const losing = await categories.listLosingNewSensitive(hr);
  expect(losing).toEqual([{ profileKey: "ADMIN", profileLabel: "Admin", scopes: ["all"] }]);
  expect(
    await categories.create(hr, { ...visas, confirmedLosingProfileKeys: ["ADMIN"] }),
  ).toMatchObject({ name: "Visas", sensitive: true });
});

test("the setup warning keeps Admin's explicit grant for Fit notes", async ({ orm, seed }) => {
  const hr = await hrHolder(orm, seed);
  const categories = documentCategoryService(orm);
  expect(await categories.listLosingNewSensitive(hr, "fit_notes")).toEqual([]);
});

test("the setup warning refuses unknown suggestions", async ({ orm, seed }) => {
  const hr = await hrHolder(orm, seed);
  const categories = documentCategoryService(orm);
  await expect(categories.listLosingNewSensitive(hr, "unknown")).rejects.toMatchObject({
    code: "NOT_FOUND",
  });
});

type Categories = ReturnType<typeof documentCategoryService>;
type Setting = Awaited<ReturnType<Categories["listSettings"]>>[number];

function payslipsOf(settings: readonly Setting[]) {
  return settings.find(({ key }) => key === "payslips")!;
}

function listedIds(listed: Awaited<ReturnType<ReturnType<typeof documentService>["listFor"]>>) {
  return listed!.categories.flatMap(({ documents }) => documents.map(({ id }) => id));
}
