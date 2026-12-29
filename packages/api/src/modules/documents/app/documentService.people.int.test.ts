import { contractDocument, documentReaders, documentService, expect, test } from "#test/support";

test("an admin sees every other person by name, including people with no documents, with counts and last added times", async ({
  orm,
  seed,
}) => {
  const { ana, ben, priya, admin } = await documentReaders(orm, seed);
  const anaAlvarez = (await seed.employee({ firstName: "Ana", lastName: "Alvarez" })).id;
  let now = new Date("2026-12-10T09:00:00Z");
  const documents = documentService(orm, { clock: () => now });
  await documents.add(admin, contractDocument(ana));
  now = new Date("2026-12-10T10:00:00Z");
  await documents.add(admin, { ...contractDocument(ana), name: "Second contract.pdf" });
  now = new Date("2026-12-10T11:00:00Z");
  await documents.add(admin, contractDocument(ben));

  const page = await documents.listPeople(admin, {});

  expect(page.edges.map(({ node }) => node)).toEqual([
    { employeeId: anaAlvarez, documentCount: 0, lastAddedAt: null },
    { employeeId: ana, documentCount: 2, lastAddedAt: new Date("2026-12-10T10:00:00Z") },
    { employeeId: ben, documentCount: 1, lastAddedAt: new Date("2026-12-10T11:00:00Z") },
    { employeeId: priya, documentCount: 0, lastAddedAt: null },
  ]);
});

test("a manager sees only their report, counting only the documents they can read", async ({
  orm,
  seed,
}) => {
  const { ana, priya, asBen, admin } = await documentReaders(orm, seed);
  let now = new Date("2026-12-10T09:00:00Z");
  const documents = documentService(orm, { clock: () => now });
  await documents.add(admin, {
    ...contractDocument(ana),
    category: "certificates",
    fileName: "Ana Silva certificate.pdf",
  });
  now = new Date("2026-12-10T10:00:00Z");
  await documents.add(admin, contractDocument(ana));
  now = new Date("2026-12-10T11:00:00Z");
  await documents.add(admin, contractDocument(priya));

  const page = await documents.listPeople(asBen, {});

  expect(page.edges.map(({ node }) => node)).toEqual([
    {
      employeeId: ana,
      documentCount: 1,
      lastAddedAt: new Date("2026-12-10T09:00:00Z"),
    },
  ]);
});

test("a plain employee gets an empty connection", async ({ orm, seed }) => {
  const { priya, asPriya, admin } = await documentReaders(orm, seed);
  const documents = documentService(orm);
  await documents.add(admin, contractDocument(priya));

  const page = await documents.listPeople(asPriya, {});

  expect(page).toEqual({
    edges: [],
    pageInfo: { hasNextPage: false, endCursor: null },
  });
});

test("search matches first or last name, ignoring case", async ({ orm, seed }) => {
  const { ana, priya, admin } = await documentReaders(orm, seed);
  const documents = documentService(orm);

  const byFirstName = await documents.listPeople(admin, { search: "ANA" });
  const byLastName = await documents.listPeople(admin, { search: "shah" });
  const none = await documents.listPeople(admin, { search: "Nobody" });

  expect(byFirstName.edges.map(({ node }) => node.employeeId)).toEqual([ana]);
  expect(byLastName.edges.map(({ node }) => node.employeeId)).toEqual([priya]);
  expect(none.edges).toEqual([]);
});

test("pages through people by first then last name", async ({ orm, seed }) => {
  const { ana, ben, priya, admin } = await documentReaders(orm, seed);
  const documents = documentService(orm);

  const first = await documents.listPeople(admin, { first: 1 });
  const second = await documents.listPeople(admin, {
    first: 1,
    after: first.pageInfo.endCursor,
  });
  const third = await documents.listPeople(admin, {
    first: 1,
    after: second.pageInfo.endCursor,
  });

  expect(
    [first, second, third].map(({ edges }) => edges.map(({ node }) => node.employeeId)),
  ).toEqual([[ana], [ben], [priya]]);
  expect([
    first.pageInfo.hasNextPage,
    second.pageInfo.hasNextPage,
    third.pageInfo.hasNextPage,
  ]).toEqual([true, true, false]);
});
