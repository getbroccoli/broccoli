import type { SecurityContext } from "@getbroccoli/sdk/security";
import { sql } from "drizzle-orm";

import { createDocumentSetupService } from "./documentSetupService";
import {
  contractDocument,
  documentFolderService,
  documentReaders,
  documentService,
  expect,
  OWNER,
  test,
} from "#test/support";

test("creates an employee folder under its parent and a company folder", async ({ orm, seed }) => {
  const { ana, admin } = await documentReaders(orm, seed);
  const createdAt = new Date("2026-12-10T09:00:00Z");
  const folders = documentFolderService(orm, { clock: () => createdAt });

  const parent = await make(folders, admin, ana, "contract", " 2026 ");
  const child = await make(folders, admin, ana, "contract", "Q1", parent.id);
  const company = await make(folders, admin, null, "handbook", "2026");

  expect(parent).toMatchObject({
    category: "contract",
    employeeId: ana,
    parentId: null,
    name: "2026",
    createdAt,
    updatedAt: createdAt,
  });
  expect(child).toMatchObject({ employeeId: ana, parentId: parent.id, name: "Q1" });
  expect(company).toMatchObject({ category: "handbook", employeeId: null, name: "2026" });
});

test("renames a folder and updates its updatedAt", async ({ orm, seed }) => {
  const { ana, admin } = await documentReaders(orm, seed);
  let now = new Date("2026-12-10T09:00:00Z");
  const folders = documentFolderService(orm, { clock: () => now });
  const created = await make(folders, admin, ana, "contract", "2026");
  now = new Date("2026-12-11T09:00:00Z");

  const renamed = await folders.rename(admin, { id: created.id, name: " 2027 " });

  expect(renamed).toMatchObject({
    id: created.id,
    category: "contract",
    employeeId: ana,
    parentId: null,
    name: "2027",
    createdAt: created.createdAt,
    updatedAt: new Date("2026-12-11T09:00:00Z"),
  });
});

test("moves a folder under another folder and back to the top level", async ({ orm, seed }) => {
  const { ana, admin } = await documentReaders(orm, seed);
  let now = new Date("2026-12-10T09:00:00Z");
  const folders = documentFolderService(orm, { clock: () => now });
  const target = await make(folders, admin, ana, "contract", "2026");
  const folder = await make(folders, admin, ana, "contract", "Drafts");
  now = new Date("2026-12-11T09:00:00Z");

  const moved = await folders.move(admin, { id: folder.id, parentId: target.id });
  now = new Date("2026-12-12T09:00:00Z");
  const back = await folders.move(admin, { id: folder.id, parentId: null });

  expect(moved).toMatchObject({
    id: folder.id,
    parentId: target.id,
    updatedAt: new Date("2026-12-11T09:00:00Z"),
  });
  expect(back).toMatchObject({
    id: folder.id,
    parentId: null,
    updatedAt: new Date("2026-12-12T09:00:00Z"),
  });
});

test("deletes an empty folder and returns its id", async ({ orm, seed }) => {
  const { ana, admin } = await documentReaders(orm, seed);
  const folders = documentFolderService(orm);
  const folder = await make(folders, admin, ana, "contract", "2026");

  expect(await folders.delete(admin, folder.id)).toBe(folder.id);
  await expect(folders.delete(admin, folder.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
});

test("refuses a blank or over-long name on create and rename", async ({ orm, seed }) => {
  const { ana, admin } = await documentReaders(orm, seed);
  const folders = documentFolderService(orm);
  const folder = await make(folders, admin, ana, "contract", "2026");

  await expect(make(folders, admin, ana, "contract", "   ")).rejects.toMatchObject(
    nameError("required"),
  );
  await expect(folders.rename(admin, { id: folder.id, name: "" })).rejects.toMatchObject(
    nameError("required"),
  );
  await expect(make(folders, admin, ana, "contract", "a".repeat(101))).rejects.toMatchObject(
    nameError("too_long"),
  );
  await expect(
    folders.rename(admin, { id: folder.id, name: "a".repeat(101) }),
  ).rejects.toMatchObject(nameError("too_long"));
});

test("refuses a sibling name ignoring case and outer spaces, and allows it elsewhere", async ({
  orm,
  seed,
}) => {
  const { ana, priya, admin } = await documentReaders(orm, seed);
  const folders = documentFolderService(orm);
  const parent = await make(folders, admin, ana, "contract", "Archive");
  await make(folders, admin, ana, "contract", "2026");
  const other = await make(folders, admin, ana, "contract", "2027");

  await expect(make(folders, admin, ana, "contract", " 2026 ")).rejects.toMatchObject(
    nameError("taken"),
  );
  await expect(folders.rename(admin, { id: other.id, name: " 2026 " })).rejects.toMatchObject(
    nameError("taken"),
  );

  await make(folders, admin, ana, "contract", "2026", parent.id);
  await make(folders, admin, ana, "payslips", "2026");
  await make(folders, admin, priya, "contract", "2026");
});

test("refuses a parent of another category or person, and a move into itself or below itself", async ({
  orm,
  seed,
}) => {
  const { ana, priya, admin } = await documentReaders(orm, seed);
  const folders = documentFolderService(orm);
  const inContract = await make(folders, admin, ana, "contract", "Contract");
  const inPayslips = await make(folders, admin, ana, "payslips", "Payslips");
  const forPriya = await make(folders, admin, priya, "contract", "Priya");
  const child = await make(folders, admin, ana, "contract", "Child", inContract.id);

  for (const parentId of [inPayslips.id, forPriya.id]) {
    await expect(make(folders, admin, ana, "contract", "Child", parentId)).rejects.toMatchObject(
      invalidParent,
    );
  }
  for (const parentId of [inContract.id, child.id]) {
    await expect(folders.move(admin, { id: inContract.id, parentId })).rejects.toMatchObject(
      invalidParent,
    );
  }
});

test("refuses an unknown category or the wrong kind", async ({ orm, seed }) => {
  const { ana, admin } = await documentReaders(orm, seed);
  const folders = documentFolderService(orm);

  for (const [employeeId, category] of [
    [ana, "handbook"],
    [ana, "custom.gone"],
    [null, "contract"],
  ] as const) {
    await expect(
      folders.create(admin, { employeeId, category, parentId: null, name: "2026" }),
    ).rejects.toMatchObject(unknownCategory);
  }
});

test("refuses deleting a folder that holds documents or folders", async ({ orm, seed }) => {
  const { ana, admin } = await documentReaders(orm, seed);
  const folders = documentFolderService(orm);
  const withDocument = await make(folders, admin, ana, "contract", "2026");
  await documentService(orm).add(admin, {
    ...contractDocument(ana),
    folderId: withDocument.id,
  });
  const withChild = await make(folders, admin, ana, "contract", "Archive");
  await make(folders, admin, ana, "contract", "Old", withChild.id);

  await expect(folders.delete(admin, withDocument.id)).rejects.toMatchObject({ code: "CONFLICT" });
  await expect(folders.delete(admin, withChild.id)).rejects.toMatchObject({ code: "CONFLICT" });
});

test("forbids an employee without a write grant creating in another person's or company category", async ({
  orm,
  seed,
}) => {
  const { priya, asAna } = await documentReaders(orm, seed);
  const folders = documentFolderService(orm);

  await expect(make(folders, asAna, priya, "contract", "2026")).rejects.toMatchObject({
    code: "FORBIDDEN",
  });
  await expect(make(folders, asAna, null, "handbook", "2026")).rejects.toMatchObject({
    code: "FORBIDDEN",
  });
});

test("hides a folder the caller cannot read behind NOT_FOUND", async ({ orm, seed }) => {
  const { ana, priya, asAna, asBen, admin } = await documentReaders(orm, seed);
  const folders = documentFolderService(orm);
  const hiddenFromBen = await make(folders, admin, ana, "payslips", "2026");
  const hiddenFromAna = await make(folders, admin, priya, "contract", "2026");

  for (const [ctx, folder] of [
    [asBen, hiddenFromBen],
    [asAna, hiddenFromAna],
  ] as const) {
    await expect(folders.rename(ctx, { id: folder.id, name: "Mine" })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(folders.move(ctx, { id: folder.id, parentId: null })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(folders.delete(ctx, folder.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
  }
});

test("forbids renaming, moving or deleting a readable folder without update or delete reach", async ({
  orm,
  seed,
}) => {
  const { ana, asAna, admin } = await documentReaders(orm, seed);
  const folders = documentFolderService(orm);
  const folder = await make(folders, admin, ana, "contract", "2026");

  await expect(folders.rename(asAna, { id: folder.id, name: "2027" })).rejects.toMatchObject({
    code: "FORBIDDEN",
  });
  await expect(folders.move(asAna, { id: folder.id, parentId: null })).rejects.toMatchObject({
    code: "FORBIDDEN",
  });
  await expect(folders.delete(asAna, folder.id)).rejects.toMatchObject({ code: "FORBIDDEN" });
});

test("refuses creating for an employee that does not exist", async ({ orm, seed }) => {
  const { admin } = await documentReaders(orm, seed);
  const folders = documentFolderService(orm);

  for (const employeeId of ["nope", "00000000-0000-4000-8000-000000000001"]) {
    await expect(make(folders, admin, employeeId, "contract", "2026")).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  }
});

test("a workspace reset deletes the company's and employees' folders", async ({
  orm,
  seed,
  transact,
}) => {
  const { ana, admin } = await documentReaders(orm, seed);
  const folders = documentFolderService(orm);
  const company = await make(folders, admin, null, "handbook", "Old company");
  await make(folders, admin, ana, "contract", "2026");

  await transact((tx) => createDocumentSetupService().deleteAll(OWNER, tx));

  await expect(folders.rename(admin, { id: company.id, name: "New" })).rejects.toMatchObject({
    code: "NOT_FOUND",
  });
  const { rows } = await orm.execute(sql`select id from document_folders`);
  expect(rows).toEqual([]);
});

function make(
  folders: ReturnType<typeof documentFolderService>,
  ctx: SecurityContext,
  employeeId: string | null,
  category: string,
  name: string,
  parentId: string | null = null,
) {
  return folders.create(ctx, { employeeId, category, parentId, name });
}

function nameError(code: "required" | "taken" | "too_long") {
  return { code: "INVALID_INPUT", fieldErrors: [{ field: "name", code }] };
}

const invalidParent = {
  code: "INVALID_INPUT",
  fieldErrors: [{ field: "parentId", code: "invalid_folder" }],
};

const unknownCategory = {
  code: "INVALID_INPUT",
  fieldErrors: [{ field: "category", code: "unknown_category" }],
};
