import { PERMISSION_PROFILES } from "@getbroccoli/sdk/security";
import { type Connection, sql, type Orm } from "@getbroccoli/sdk/db";
import type { HistoryLine } from "@getbroccoli/sdk/records";

import {
  addDocuments,
  contractDocument,
  createRecordHistoryReaderService,
  documentCategoryService,
  documentPeople,
  documentReaders,
  documentRecordTypeFor,
  documentService,
  documentSetupService,
  documentVisibilityService,
  employeeHistoryOf,
  employeeRecordType,
  expect,
  handbookDocument,
  OWNER,
  recordHistory,
  hrHolder,
  signedIn,
  test,
  VISA_CATEGORY_ID,
  VISA_CATEGORY_KEY,
} from "#test/support";

/** Admin's grant on every ordinary document category, without the sensitive one. */
const MANAGE_ALL_ONLY = PERMISSION_PROFILES.ADMIN.grants.filter(
  ({ key }) => key === "document.manage.all",
);

test("rename and move write one history line each and change updated_at", async ({ orm, seed }) => {
  const { ana, admin } = await documentPeople(orm, seed);
  let now = new Date("2026-12-10T09:00:00Z");
  const documents = documentService(orm, { clock: () => now });
  const added = await documents.add(admin, contractDocument(ana));

  now = new Date("2026-12-10T10:00:00Z");
  const renamed = await documents.rename(admin, { id: added.id, name: "Signed contract" });
  now = new Date("2026-12-10T11:00:00Z");
  const moved = await documents.move(admin, { id: added.id, category: "other" });

  expect(renamed).toMatchObject({
    name: "Signed contract",
    category: "contract",
    updatedAt: new Date("2026-12-10T10:00:00Z"),
  });
  expect(moved).toMatchObject({
    name: "Signed contract",
    category: "other",
    addedAt: new Date("2026-12-10T09:00:00Z"),
    updatedAt: new Date("2026-12-10T11:00:00Z"),
  });
  const [moveLine, renameLine] = await employeeHistoryOf(orm, ana);
  expect(moveLine!.changes).toEqual([
    {
      field: "document",
      oldValue: added.id,
      newValue: added.id,
      oldLabel: "Signed contract",
      newLabel: "Signed contract",
    },
    {
      field: "documentCategory",
      oldValue: added.id,
      newValue: added.id,
      oldLabel: "Contract",
      newLabel: "Other",
    },
  ]);
  expect(renameLine!.changes).toEqual([
    {
      field: "document",
      oldValue: added.id,
      newValue: added.id,
      oldLabel: "Ana Silva contract.pdf",
      newLabel: "Signed contract",
    },
  ]);
  expect(await employeeHistoryOf(orm, ana)).toHaveLength(3);
});

test("a reader without document read sees the history lines with hidden values; an admin sees them after the delete", async ({
  orm,
  seed,
}) => {
  const { ana, priya, admin } = await documentPeople(orm, seed);
  const documents = documentService(orm);
  const added = await documents.add(admin, contractDocument(ana));
  await documents.delete(admin, added.id);
  const lines = await employeeHistoryOf(orm, ana);
  const reader = historyReader(orm);
  const employee = signedIn(orm, { employeeId: priya, profiles: ["EMPLOYEE"] });

  const hidden = await reader.hideOutOfScopeReferences(employee, lines);
  const shown = await reader.hideOutOfScopeReferences(admin, lines);

  expect(hidden.map(({ changes }) => changes)).toEqual([
    [
      hiddenChange("document", { oldHidden: true, newHidden: false }),
      hiddenChange("documentCategory", { oldHidden: true, newHidden: false }),
    ],
    [
      hiddenChange("document", { oldHidden: false, newHidden: true }),
      hiddenChange("documentCategory", { oldHidden: false, newHidden: true }),
    ],
  ]);
  expect(shown.map(({ changes }) => changes)).toEqual([DELETED_AND_HIDDEN, ADDED_AND_HIDDEN]);
});

test("Ben reads the history values of Ana's performance review but sees Hidden for her fit note", async ({
  orm,
  seed,
}) => {
  const { ana, asBen, admin } = await documentReaders(orm, seed);
  const ids = await addDocuments(orm, admin, ana, ["performance_review", "fit_notes"]);

  const [fitNoteLine, reviewLine] = await historyReader(orm).hideOutOfScopeReferences(
    asBen,
    await employeeHistoryOf(orm, ana),
  );

  expect(reviewLine!.changes).toMatchObject([
    { field: "document", newValue: ids.performance_review, newLabel: "performance_review.pdf" },
    { field: "documentCategory", newValue: ids.performance_review, newLabel: "Performance review" },
  ]);
  expect(fitNoteLine!.changes).toEqual(ADDED_AND_HIDDEN);
});

test("Ana sees Hidden for her disciplinary note's lines", async ({ orm, seed }) => {
  const { ana, asAna, admin } = await documentReaders(orm, seed);
  const ids = await addDocuments(orm, admin, ana, ["contract", "disciplinary"]);

  const [disciplinaryLine, contractLine] = await historyReader(orm).hideOutOfScopeReferences(
    asAna,
    await employeeHistoryOf(orm, ana),
  );

  expect(contractLine!.changes).toMatchObject([
    { field: "document", newValue: ids.contract, newLabel: "contract.pdf" },
    { field: "documentCategory", newValue: ids.contract, newLabel: "Contract" },
  ]);
  expect(disciplinaryLine!.changes).toEqual(ADDED_AND_HIDDEN);
});

test("after a delete, only a reader of every category sees the values", async ({ orm, seed }) => {
  const { ana, asBen, admin } = await documentReaders(orm, seed);
  const ids = await addDocuments(orm, admin, ana, ["performance_review"]);
  await documentService(orm).delete(admin, ids.performance_review!);
  const lines = await employeeHistoryOf(orm, ana);
  const reader = historyReader(orm);

  const [benDelete] = await reader.hideOutOfScopeReferences(asBen, lines);
  const [adminDelete] = await reader.hideOutOfScopeReferences(admin, lines);

  expect(benDelete!.changes).toEqual(DELETED_AND_HIDDEN);
  expect(adminDelete!.changes).toEqual(DELETED_AND_HIDDEN);
});

test("a profile holding only document.manage.all sees Hidden for a deleted fit note", async ({
  orm,
  seed,
}) => {
  const { ana, chris, admin } = await documentReaders(orm, seed);
  const ids = await addDocuments(orm, admin, ana, ["fit_notes"]);
  await documentService(orm).delete(admin, ids.fit_notes!);
  const manageAll = signedIn(orm, {
    employeeId: chris,
    grants: MANAGE_ALL_ONLY,
  });

  const [deleteLine] = await historyReader(orm).hideOutOfScopeReferences(
    manageAll,
    await employeeHistoryOf(orm, ana),
  );

  expect(deleteLine!.changes).toEqual(DELETED_AND_HIDDEN);
});

test("a company document's added, renamed, moved and deleted lines sit on the document's own history and on no employee's", async ({
  orm,
  seed,
}) => {
  const { admin } = await documentReaders(orm, seed);
  const documents = documentService(orm);
  const { id } = await documents.add(admin, handbookDocument());

  await documents.rename(admin, { id, name: "Handbook 2027" });
  await documents.move(admin, { id, category: "policies" });
  await documents.delete(admin, id);

  const lines = (await recordHistory.read(orm, "document", id, {})).edges.map(({ node }) => node);
  expect(lines.map(({ changes }) => changes)).toEqual([
    [
      {
        field: "document",
        oldValue: id,
        newValue: null,
        oldLabel: "Handbook 2027",
        newLabel: null,
      },
      {
        field: "documentCategory",
        oldValue: id,
        newValue: null,
        oldLabel: "Policies",
        newLabel: null,
      },
    ],
    [
      {
        field: "document",
        oldValue: id,
        newValue: id,
        oldLabel: "Handbook 2027",
        newLabel: "Handbook 2027",
      },
      {
        field: "documentCategory",
        oldValue: id,
        newValue: id,
        oldLabel: "Handbook",
        newLabel: "Policies",
      },
    ],
    [
      {
        field: "document",
        oldValue: id,
        newValue: id,
        oldLabel: "Employee handbook.pdf",
        newLabel: "Handbook 2027",
      },
    ],
    [
      {
        field: "document",
        oldValue: null,
        newValue: id,
        oldLabel: null,
        newLabel: "Employee handbook.pdf",
      },
      {
        field: "documentCategory",
        oldValue: null,
        newValue: id,
        oldLabel: null,
        newLabel: "Handbook",
      },
    ],
  ]);
  const { rows } = await orm.execute(
    sql`select id from record_history where record_type = 'employee'`,
  );
  expect(rows).toEqual([]);
});

test("a workspace reset purges a company document's history", async ({ orm, seed, transact }) => {
  const { admin } = await documentReaders(orm, seed);
  const documents = documentService(orm);
  const { id } = await documents.add(admin, handbookDocument());
  await documents.rename(admin, { id, name: "Handbook 2027" });

  await transact((tx) => documentSetupService(orm).deleteAll(OWNER, tx));

  expect((await recordHistory.read(orm, "document", id, {})).edges).toEqual([]);
});

test("a deleted document from a deleted sensitive category stays hidden from Admin; the owner still sees it", async ({
  orm,
  seed,
}) => {
  const hr = await hrHolder(orm, seed);
  const { ana, admin } = await documentReaders(orm, seed);
  const owner = signedIn(orm, { employeeId: null, profiles: ["EMPLOYEE", "OWNER"] });
  const categories = documentCategoryService(orm, () => VISA_CATEGORY_ID);
  await categories.create(hr, { name: "Visa letters", kind: "EMPLOYEE_DOCUMENTS" });
  const ids = await addDocuments(orm, admin, ana, [VISA_CATEGORY_KEY]);
  await categories.setSensitive(hr, {
    key: VISA_CATEGORY_KEY,
    sensitive: true,
    confirmedLosingProfileKeys: ["ADMIN"],
  });
  await documentService(orm).delete(owner, ids[VISA_CATEGORY_KEY]!);
  await categories.delete(hr, VISA_CATEGORY_KEY);
  const lines = await employeeHistoryOf(orm, ana);
  const reader = historyReader(orm);

  const [adminDelete] = await reader.hideOutOfScopeReferences(admin, lines);
  const [ownerDelete] = await reader.hideOutOfScopeReferences(owner, lines);

  expect(adminDelete!.changes).toEqual(DELETED_AND_HIDDEN);
  expect(ownerDelete!.changes).toMatchObject([
    { field: "document", oldValue: ids[VISA_CATEGORY_KEY], oldLabel: `${VISA_CATEGORY_KEY}.pdf` },
    { field: "documentCategory", oldValue: ids[VISA_CATEGORY_KEY], oldLabel: "Visa letters" },
  ]);
});

test("Ben's history pages leave out Ana's fit note without coming up short", async ({
  orm,
  seed,
}) => {
  const { ana, asBen, admin } = await documentReaders(orm, seed);
  const ids = await addDocuments(orm, admin, ana, [
    "performance_review",
    "fit_notes",
    "certificates",
    "disciplinary",
  ]);
  const reader = historyReader(orm);

  const first = await reader.readHistory(asBen, "employee", ana, { first: 1 });
  const second = await reader.readHistory(asBen, "employee", ana, {
    first: 1,
    after: first.pageInfo.endCursor,
  });

  expect(documentsIn(first)).toEqual([ids.certificates]);
  expect(first.pageInfo.hasNextPage).toBe(true);
  expect(documentsIn(second)).toEqual([ids.performance_review]);
  expect(second.pageInfo.hasNextPage).toBe(false);
});

test("Ana's history says nothing of a document made visible to HR only, and other changes stay", async ({
  orm,
  seed,
  transact,
}) => {
  const { ana, asAna, admin } = await documentReaders(orm, seed);
  const { contract } = await addDocuments(orm, admin, ana, ["contract"]);
  await transact((tx) =>
    recordHistory.append(OWNER, tx, {
      recordType: "employee",
      operation: "UPDATED",
      cause: { kind: "EDITED_DIRECTLY" },
      records: [
        { recordId: ana, changes: [{ field: "jobTitle", oldValue: null, newValue: "Designer" }] },
      ],
    }),
  );
  const reader = historyReader(orm);
  const before = await reader.readHistory(asAna, "employee", ana, {});

  await documentVisibilityService(orm).setVisibility(admin, {
    id: contract!,
    visibility: "VISIBLE_TO_HR_ONLY",
  });
  const after = await reader.readHistory(asAna, "employee", ana, {});

  expect(fieldsIn(before)).toEqual([["jobTitle"], ["document", "documentCategory"]]);
  expect(fieldsIn(after)).toEqual([["jobTitle"]]);
});

test("a deleted document's lines stay on the owner's page and leave Ben's", async ({
  orm,
  seed,
}) => {
  const { ana, asBen, admin } = await documentReaders(orm, seed);
  const owner = signedIn(orm, { employeeId: null, profiles: ["EMPLOYEE", "OWNER"] });
  const ids = await addDocuments(orm, admin, ana, ["performance_review"]);
  await documentService(orm).delete(admin, ids.performance_review!);
  const reader = historyReader(orm);

  const bens = await reader.readHistories(asBen, "employee", [ana], {});
  const owners = await reader.readHistories(owner, "employee", [ana], {});

  expect(bens.get(ana)!.edges).toEqual([]);
  expect(owners.get(ana)!.edges).toHaveLength(2);
});

const ADDED_AND_HIDDEN = [
  hiddenChange("document", { oldHidden: false, newHidden: true }),
  hiddenChange("documentCategory", { oldHidden: false, newHidden: true }),
];

const DELETED_AND_HIDDEN = [
  hiddenChange("document", { oldHidden: true, newHidden: false }),
  hiddenChange("documentCategory", { oldHidden: true, newHidden: false }),
];

/** A hidden history change: both sides null, with the side that held an id marked hidden. */
function hiddenChange(field: string, hidden: { oldHidden: boolean; newHidden: boolean }) {
  return { field, oldValue: null, newValue: null, oldLabel: null, newLabel: null, ...hidden };
}

function documentsIn({ edges }: Connection<HistoryLine>) {
  return edges.map(({ node }) => node.changes.find(({ field }) => field === "document")?.newValue);
}

function fieldsIn({ edges }: Connection<HistoryLine>) {
  return edges.map(({ node }) => node.changes.map(({ field }) => field));
}

function historyReader(orm: Orm) {
  return createRecordHistoryReaderService(orm, {
    employee: employeeRecordType(orm),
    document: documentRecordTypeFor(orm),
  });
}
