import type { Connection } from "@getbroccoli/sdk/db";

import {
  ADMIN,
  addDocuments,
  documentReaders,
  documentService,
  expect,
  handbookDocument,
  test,
} from "#test/support";

import type { Document } from "../domain";

// An ordinary, a sensitive, and both report-readable categories.
const SOME_OF_EACH_KIND = ["contract", "fit_notes", "certificates", "performance_review"];

test("Ben's list holds Ana's performance review and certificate only", async ({ orm, seed }) => {
  const { ana, ben, asBen, admin } = await documentReaders(orm, seed);
  const ids = await addDocuments(orm, admin, ana, SOME_OF_EACH_KIND);
  await addDocuments(orm, admin, ben, ["certificates"]);
  const documents = documentService(orm);

  const page = await documents.list(asBen, {});

  expect(new Set(nodeIds(page))).toEqual(new Set([ids.performance_review, ids.certificates]));
  expect(page.pageInfo.hasNextPage).toBe(false);
  expect(await documents.listCategories(asBen)).toEqual([
    expect.objectContaining({ key: "certificates", name: "Certificates and training" }),
    expect.objectContaining({ key: "performance_review", name: "Performance review" }),
  ]);
});

test("Ana's document list is null", async ({ orm, seed }) => {
  const { asAna } = await documentReaders(orm, seed);

  expect(await documentService(orm).listCategories(asAna)).toBeNull();
});

test("an admin's list filters by category and employee and searches by name", async ({
  orm,
  seed,
}) => {
  const { ana, ben, admin } = await documentReaders(orm, seed);
  const anas = await addDocuments(orm, admin, ana, ["contract", "fit_notes"]);
  const bens = await addDocuments(orm, admin, ben, ["contract"]);
  const documents = documentService(orm);

  const byCategory = await documents.list(admin, { filter: { category: "fit_notes" } });
  const byEmployee = await documents.list(admin, { filter: { employeeId: ben } });
  const bySearch = await documents.list(admin, { filter: { search: " NOTES " } });

  expect(nodeIds(byCategory)).toEqual([anas.fit_notes]);
  expect(nodeIds(byEmployee)).toEqual([bens.contract]);
  expect(nodeIds(bySearch)).toEqual([anas.fit_notes]);
});

test("Ben's filters and search never reach past his grants", async ({ orm, seed }) => {
  const { ana, priya, asBen, admin } = await documentReaders(orm, seed);
  const ids = await addDocuments(orm, admin, ana, ["payslips", "fit_notes", "certificates"]);
  await addDocuments(orm, admin, priya, ["certificates"]);
  const documents = documentService(orm);

  const byCategory = await documents.list(asBen, { filter: { category: "fit_notes" } });
  const byEmployee = await documents.list(asBen, { filter: { employeeId: priya } });
  const bySearch = await documents.list(asBen, { filter: { search: "pdf" } });

  expect(nodeIds(byCategory)).toEqual([]);
  expect(nodeIds(byEmployee)).toEqual([]);
  expect(nodeIds(bySearch)).toEqual([ids.certificates]);
});

test("a list keeps the chosen categories and leaves out the excluded ones", async ({
  orm,
  seed,
}) => {
  const { ana, admin } = await documentReaders(orm, seed);
  const ids = await addDocuments(orm, admin, ana, ["payslips", "fit_notes", "certificates"]);
  const documents = documentService(orm);

  const chosen = await documents.list(admin, {
    filter: { categories: ["payslips", "fit_notes"], excludedCategories: ["fit_notes"] },
  });
  const others = await documents.list(admin, { filter: { excludedCategories: ["payslips"] } });

  expect(nodeIds(chosen)).toEqual([ids.payslips]);
  expect(nodeIds(others).toSorted()).toEqual([ids.fit_notes, ids.certificates].toSorted());
});

test("a category filter the reader's grants do not reach lists none", async ({ orm, seed }) => {
  const { ana, asBen, admin } = await documentReaders(orm, seed);
  await addDocuments(orm, admin, ana, ["certificates"]);

  const page = await documentService(orm).list(asBen, { filter: { category: "no_such_category" } });

  expect(nodeIds(page)).toEqual([]);
});

test("an employee id that is no uuid lists none", async ({ orm, seed }) => {
  const { ana, admin } = await documentReaders(orm, seed);
  await addDocuments(orm, admin, ana, ["contract"]);

  const page = await documentService(orm).list(admin, { filter: { employeeId: "not-a-uuid" } });

  expect(nodeIds(page)).toEqual([]);
});

test("a page of one still pages through every reachable document and never a sensitive one", async ({
  orm,
  seed,
}) => {
  const { ana, asBen, admin } = await documentReaders(orm, seed);
  const ids = await addDocuments(orm, admin, ana, SOME_OF_EACH_KIND);
  const documents = documentService(orm);

  const first = await documents.list(asBen, { first: 1 });
  const second = await documents.list(asBen, { first: 1, after: first.pageInfo.endCursor! });

  expect([first.pageInfo.hasNextPage, second.pageInfo.hasNextPage]).toEqual([true, false]);
  expect([nodeIds(first).length, nodeIds(second).length]).toEqual([1, 1]);
  expect(new Set([...nodeIds(first), ...nodeIds(second)])).toEqual(
    new Set([ids.performance_review, ids.certificates]),
  );
});

test("a caller with no employee lists no company document", async ({ orm, seed }) => {
  const { ana, admin } = await documentReaders(orm, seed);
  const documents = documentService(orm);
  await documents.add(admin, handbookDocument());
  const ids = await addDocuments(orm, admin, ana, ["contract"]);

  const page = await documents.list(ADMIN, {});

  expect(nodeIds(page)).toEqual([ids.contract]);
});

test("the People list's pages and category filter skip company documents", async ({
  orm,
  seed,
}) => {
  const { ana, admin } = await documentReaders(orm, seed);
  const documents = documentService(orm);
  const ids = await addDocuments(orm, admin, ana, ["contract"]);
  await documents.add(admin, handbookDocument());

  const first = await documents.list(ADMIN, { first: 1 });
  const byCategory = await documents.list(ADMIN, { filter: { category: "handbook" } });

  expect(nodeIds(first)).toEqual([ids.contract]);
  expect(first.pageInfo.hasNextPage).toBe(false);
  expect(nodeIds(byCategory)).toEqual([]);
});

test("an invalid cursor is refused on after", async ({ orm, seed }) => {
  const { admin } = await documentReaders(orm, seed);

  await expect(documentService(orm).list(admin, { after: "not-a-cursor" })).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "after", code: "invalid" }],
  });
});

test("a search over 100 characters is refused on search", async ({ orm, seed }) => {
  const { admin } = await documentReaders(orm, seed);

  await expect(
    documentService(orm).list(admin, { filter: { search: "a".repeat(101) } }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "search", code: "too_long" }],
  });
});

function nodeIds(page: Connection<Document>) {
  return page.edges.map(({ node }) => node.id);
}
