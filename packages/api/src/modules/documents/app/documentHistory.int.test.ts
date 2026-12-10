import type { Orm } from "@getbroccoli/sdk/db";

import {
  contractDocument,
  createRecordHistoryReaderService,
  documentPeople,
  documentRecordType,
  documentService,
  employeeHistoryOf,
  employeeRecordType,
  expect,
  signedIn,
  test,
} from "#test/support";

test("rename and move write one history line each and change updated_at", async ({ orm, seed }) => {
  const { ana, admin } = await documentPeople(orm, seed);
  let now = new Date("2026-12-10T09:00:00Z");
  const documents = documentService(orm, () => now);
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
  expect(shown.map(({ changes }) => changes)).toMatchObject([
    [
      {
        field: "document",
        oldValue: added.id,
        oldLabel: "Ana Silva contract.pdf",
        oldHidden: false,
      },
      { field: "documentCategory", oldValue: added.id, oldLabel: "Contract", oldHidden: false },
    ],
    [
      {
        field: "document",
        newValue: added.id,
        newLabel: "Ana Silva contract.pdf",
        newHidden: false,
      },
      { field: "documentCategory", newValue: added.id, newLabel: "Contract", newHidden: false },
    ],
  ]);
});

/** A hidden history change: both sides null, with the side that held an id marked hidden. */
function hiddenChange(field: string, hidden: { oldHidden: boolean; newHidden: boolean }) {
  return { field, oldValue: null, newValue: null, oldLabel: null, newLabel: null, ...hidden };
}

function historyReader(orm: Orm) {
  return createRecordHistoryReaderService(orm, {
    employee: employeeRecordType(orm),
    document: documentRecordType(orm),
  });
}
