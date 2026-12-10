import { PERMISSION_PROFILES } from "@getbroccoli/sdk/security";
import {
  addDocuments,
  CONTRACT_PDF,
  contractDocument,
  documentReaders,
  documentService,
  expect,
  signedIn,
  storedFileIds,
  test,
} from "#test/support";

import type { EmployeeDocuments } from "./documentService";

/** Every employee document category key, in display order. */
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

/** Admin's grant on every ordinary document category, without the sensitive one. */
const MANAGE_ALL_ONLY = PERMISSION_PROFILES.ADMIN.grants.filter(
  ({ key }) => key === "document.manage.all",
);

test("Ana lists her contract and payslips but not her disciplinary note", async ({ orm, seed }) => {
  const { ana, asAna, admin } = await documentReaders(orm, seed);
  const ids = await addDocuments(orm, admin, ana, ["contract", "payslips", "disciplinary"]);

  const listed = await documentService(orm).listFor(asAna, ana);

  expect(categoryKeys(listed)).toEqual([
    "contract",
    "payslips",
    "fit_notes",
    "certificates",
    "performance_review",
    "other",
  ]);
  expect(listedIds(listed)).toEqual([ids.contract, ids.payslips]);
  expect(listed!.canAdd).toBe(false);
});

test("Ben lists Ana's performance review and certificates but not her payslips or fit notes", async ({
  orm,
  seed,
}) => {
  const { ana, asBen, admin } = await documentReaders(orm, seed);
  const ids = await addDocuments(orm, admin, ana, [
    "payslips",
    "fit_notes",
    "certificates",
    "performance_review",
  ]);

  const listed = await documentService(orm).listFor(asBen, ana);

  expect(categoryKeys(listed)).toEqual(["certificates", "performance_review"]);
  expect(listedIds(listed)).toEqual([ids.certificates, ids.performance_review]);
});

test("Ben lists nothing of Priya", async ({ orm, seed }) => {
  const { priya, asBen, admin } = await documentReaders(orm, seed);
  await addDocuments(orm, admin, priya, ["contract", "certificates"]);

  expect(await documentService(orm).listFor(asBen, priya)).toBeNull();
});

test("Ben lists nothing of a second-level report's fit notes", async ({ orm, seed }) => {
  const { ana, asBen, admin } = await documentReaders(orm, seed);
  const dan = (await seed.employee({ firstName: "Dan", lastName: "Reyes" })).id;
  await seed.manager(dan, ana);
  const ids = await addDocuments(orm, admin, dan, ["fit_notes", "certificates"]);

  const listed = await documentService(orm).listFor(asBen, dan);

  expect(categoryKeys(listed)).toEqual(["certificates", "performance_review"]);
  expect(listedIds(listed)).toEqual([ids.certificates]);
});

test("an admin lists every category, fit notes included", async ({ orm, seed }) => {
  const { ana, admin } = await documentReaders(orm, seed);
  const ids = await addDocuments(orm, admin, ana, EMPLOYEE_DOCUMENT_CATEGORIES);

  const listed = await documentService(orm).listFor(admin, ana);

  expect(categoryKeys(listed)).toEqual(EMPLOYEE_DOCUMENT_CATEGORIES);
  expect(listedIds(listed)).toEqual(EMPLOYEE_DOCUMENT_CATEGORIES.map((category) => ids[category]));
  expect(listed!.canAdd).toBe(true);
});

test("a profile holding only document.manage.all lists no sensitive category", async ({
  orm,
  seed,
}) => {
  const { ana, chris, admin } = await documentReaders(orm, seed);
  const ids = await addDocuments(orm, admin, ana, ["contract", "fit_notes", "disciplinary"]);
  const manageAll = signedIn(orm, { employeeId: chris, grants: MANAGE_ALL_ONLY });

  const listed = await documentService(orm).listFor(manageAll, ana);

  expect(categoryKeys(listed)).toEqual([
    "contract",
    "payslips",
    "certificates",
    "performance_review",
    "other",
  ]);
  expect(listedIds(listed)).toEqual([ids.contract]);
});

test("Ana opens her payslip and gets not found for her disciplinary note", async ({
  orm,
  seed,
}) => {
  const { ana, asAna, admin } = await documentReaders(orm, seed);
  const ids = await addDocuments(orm, admin, ana, ["payslips", "disciplinary"]);
  const documents = documentService(orm);

  expect(await documents.readDownload(asAna, ids.payslips!)).toMatchObject({
    name: "payslips.pdf",
    content: CONTRACT_PDF,
  });
  expect(await documents.readDownload(asAna, ids.disciplinary!)).toBeNull();
});

test("Ben gets not found for Ana's payslip", async ({ orm, seed }) => {
  const { ana, asBen, admin } = await documentReaders(orm, seed);
  const ids = await addDocuments(orm, admin, ana, ["payslips"]);

  expect(await documentService(orm).readDownload(asBen, ids.payslips!)).toBeNull();
});

test("moving into a category the caller does not reach is forbidden", async ({ orm, seed }) => {
  const { ana, chris, admin } = await documentReaders(orm, seed);
  const ids = await addDocuments(orm, admin, ana, ["contract"]);
  const manageAll = signedIn(orm, { employeeId: chris, grants: MANAGE_ALL_ONLY });
  const documents = documentService(orm);

  await expect(
    documents.move(manageAll, { id: ids.contract!, category: "fit_notes" }),
  ).rejects.toMatchObject({ code: "FORBIDDEN" });

  expect((await documents.listFor(admin, ana))!.categories[0]!.documents).toMatchObject([
    { id: ids.contract, category: "contract" },
  ]);
});

test("Ana and Ben cannot add, rename, move or delete", async ({ orm, seed }) => {
  const { ana, asAna, asBen, admin } = await documentReaders(orm, seed);
  const ids = await addDocuments(orm, admin, ana, ["contract", "performance_review"]);
  const documents = documentService(orm);

  for (const [ctx, id] of [
    [asAna, ids.contract!],
    [asBen, ids.performance_review!],
  ] as const) {
    await expect(documents.add(ctx, contractDocument(ana))).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(documents.rename(ctx, { id, name: "Mine" })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(documents.move(ctx, { id, category: "other" })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(documents.delete(ctx, id)).rejects.toMatchObject({ code: "FORBIDDEN" });
  }
  expect(await storedFileIds(orm)).toHaveLength(2);
});

function categoryKeys(listed: EmployeeDocuments | null) {
  return listed!.categories.map(({ category }) => category.key);
}

function listedIds(listed: EmployeeDocuments | null) {
  return listed!.categories.flatMap(({ documents }) => documents.map(({ id }) => id));
}
