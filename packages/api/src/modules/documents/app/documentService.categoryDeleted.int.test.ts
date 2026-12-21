import type { Orm } from "@getbroccoli/sdk/db";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import {
  contractDocument,
  documentCategoryService,
  documentFolderService,
  documentPeople,
  documentService,
  employeeHistoryOf,
  expect,
  hrHolder,
  storedFileIds,
  test,
  testTransactor,
  VISA_CATEGORY_ID,
  VISA_CATEGORY_KEY,
} from "#test/support";

const unknownCategory = {
  code: "INVALID_INPUT",
  fieldErrors: [{ field: "category", code: "unknown_category" }],
};

test("an add whose category is deleted after its check is refused as an unknown category", async ({
  orm,
  seed,
}) => {
  const hr = await hrHolder(orm, seed);
  const { ana, admin } = await documentPeople(orm, seed);
  const documents = await serviceDeletingVisaBeforeWrite(orm, hr);

  await expect(
    documents.add(admin, { ...contractDocument(ana), category: VISA_CATEGORY_KEY }),
  ).rejects.toMatchObject(unknownCategory);

  expect(await storedFileIds(orm)).toEqual([]);
});

test("a move into a category deleted after its check is refused as an unknown category", async ({
  orm,
  seed,
}) => {
  const hr = await hrHolder(orm, seed);
  const { ana, admin } = await documentPeople(orm, seed);
  const added = await documentService(orm).add(admin, contractDocument(ana));
  const documents = await serviceDeletingVisaBeforeWrite(orm, hr);

  await expect(
    documents.move(admin, { id: added.id, category: VISA_CATEGORY_KEY }),
  ).rejects.toMatchObject(unknownCategory);

  expect(await employeeHistoryOf(orm, ana)).toHaveLength(1);
});

test("a folder made in a category deleted after its check is refused as an unknown category", async ({
  orm,
  seed,
}) => {
  const hr = await hrHolder(orm, seed);
  const { ana, admin } = await documentPeople(orm, seed);
  const categories = await addVisa(orm, hr);
  const transact = testTransactor(orm);
  const folders = documentFolderService(orm, {
    transact: async (work) => {
      await categories.delete(hr, VISA_CATEGORY_KEY);
      return transact(work);
    },
  });

  await expect(
    folders.create(admin, {
      employeeId: ana,
      category: VISA_CATEGORY_KEY,
      parentId: null,
      name: "2026",
    }),
  ).rejects.toMatchObject(unknownCategory);
});

/** Adds the empty "Visa letters" category; the service deletes it just before its write transaction. */
async function serviceDeletingVisaBeforeWrite(orm: Orm, hr: SecurityContext) {
  const categories = await addVisa(orm, hr);
  const transact = testTransactor(orm);
  return documentService(orm, {
    transact: async (work) => {
      await categories.delete(hr, VISA_CATEGORY_KEY);
      return transact(work);
    },
  });
}

async function addVisa(orm: Orm, hr: SecurityContext) {
  const categories = documentCategoryService(orm, () => VISA_CATEGORY_ID);
  await categories.create(hr, { name: "Visa letters", kind: "EMPLOYEE_DOCUMENTS" });
  return categories;
}
