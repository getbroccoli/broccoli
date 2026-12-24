import type { Orm } from "@getbroccoli/sdk/db";
import type { SecurityContext } from "@getbroccoli/sdk/security";
import {
  actingAs,
  contractDocument,
  documentCategoryService,
  documentFolderService,
  documentReaders,
  documentService,
  documentVisibilityService,
  employeeHistoryOf,
  expect,
  handbookDocument,
  hrHolder,
  signedIn,
  test,
} from "#test/support";

import type { EmployeeDocumentVisibility } from "../domain";
import type { DocumentSections } from "./documentList";

const READERS_BY_VISIBILITY: [EmployeeDocumentVisibility, string[]][] = [
  ["VISIBLE_TO_HR_ONLY", ["admin"]],
  ["VISIBLE_TO_HR_AND_EMPLOYEE", ["ana", "admin"]],
  ["VISIBLE_TO_HR_AND_MANAGER", ["ben", "admin"]],
  ["VISIBLE_TO_HR_EMPLOYEE_AND_MANAGER", ["ana", "ben", "admin"]],
];

test.for(READERS_BY_VISIBILITY)(
  "a file %s opens for %s and nobody else",
  async ([visibility, expected], { orm, seed }) => {
    const { ana, asAna, asBen, asPriya, admin } = await documentReaders(orm, seed);
    const { id } = await documentService(orm).add(admin, { ...contractDocument(ana), visibility });

    const readers = { ana: asAna, ben: asBen, priya: asPriya, admin };
    const opened = await Promise.all(
      Object.entries(readers).map(async ([name, ctx]) =>
        (await opens(orm, ctx, id)) ? [name] : [],
      ),
    );

    expect(opened.flat()).toEqual(expected);
  },
);

test("a manager's manager does not read a file shared with the manager", async ({ orm, seed }) => {
  const { ana, ben, priya, asPriya, admin } = await documentReaders(orm, seed);
  await seed.manager(ben, priya);

  const { id } = await documentService(orm).add(admin, {
    ...contractDocument(ana),
    visibility: "VISIBLE_TO_HR_AND_MANAGER",
  });

  expect(await opens(orm, asPriya, id)).toBe(false);
});

test("lists and people show a manager only the files shared with them", async ({ orm, seed }) => {
  const { ana, asBen, admin } = await documentReaders(orm, seed);
  const documents = documentService(orm);
  const shared = await documents.add(admin, {
    ...contractDocument(ana),
    visibility: "VISIBLE_TO_HR_AND_MANAGER",
  });
  await documents.add(admin, { ...contractDocument(ana), visibility: "VISIBLE_TO_HR_ONLY" });

  const list = await documents.list(asBen, {});
  const people = await documents.listPeople(asBen, {});

  expect(list.edges.map(({ node }) => node.id)).toEqual([shared.id]);
  expect(people.edges.map(({ node }) => node.employeeId)).toEqual([ana]);
  expect((await documents.listCategories(asBen))?.map(({ key }) => key)).toEqual(
    expect.arrayContaining(["contract"]),
  );
});

test("someone acting as Ana does not open a file shared with her", async ({ orm, seed }) => {
  const { ana, admin } = await documentReaders(orm, seed);
  const { id } = await documentService(orm).add(admin, {
    ...contractDocument(ana),
    visibility: "VISIBLE_TO_HR_AND_EMPLOYEE",
  });

  expect(await opens(orm, actingAs(orm, { actor: admin, employeeId: ana }), id)).toBe(false);
});

test("a new file starts with its category's visibility and keeps it when that changes", async ({
  orm,
  seed,
}) => {
  const { ana, admin } = await documentReaders(orm, seed);
  const hr = await hrHolder(orm, seed);
  const categories = documentCategoryService(orm);
  const documents = documentService(orm);
  await categories.setVisibility(hr, { key: "contract", visibility: "VISIBLE_TO_HR_AND_EMPLOYEE" });
  const before = await documents.add(admin, contractDocument(ana));

  await categories.setVisibility(hr, { key: "contract", visibility: "VISIBLE_TO_HR_ONLY" });
  const after = await documents.add(admin, contractDocument(ana));

  const { edges } = await documents.list(admin, { filter: { employeeId: ana } });
  expect(edges.map(({ node }) => [node.id, node.visibility])).toEqual([
    [after.id, "VISIBLE_TO_HR_ONLY"],
    [before.id, "VISIBLE_TO_HR_AND_EMPLOYEE"],
  ]);
});

test("a company file follows its category when that changes", async ({ orm, seed }) => {
  const { asPriya, admin } = await documentReaders(orm, seed);
  const hr = await hrHolder(orm, seed);
  const categories = documentCategoryService(orm);
  const { id } = await documentService(orm).add(admin, handbookDocument());
  await categories.setVisibility(hr, { key: "handbook", visibility: "VISIBLE_TO_EVERYONE" });
  expect(await opens(orm, asPriya, id)).toBe(true);

  await categories.setVisibility(hr, { key: "handbook", visibility: "VISIBLE_TO_HR_ONLY" });

  expect(await opens(orm, asPriya, id)).toBe(false);
  expect(await opens(orm, admin, id)).toBe(true);
});

test("refuses everyone as the visibility of an employee category", async ({ orm, seed }) => {
  const hr = await hrHolder(orm, seed);

  await expect(
    documentCategoryService(orm).setVisibility(hr, {
      key: "contract",
      visibility: "VISIBLE_TO_EVERYONE",
    }),
  ).rejects.toMatchObject({ code: "INVALID_INPUT" });
});

test("changing who sees a file writes a history line on the employee", async ({ orm, seed }) => {
  const { ana, asAna, admin } = await documentReaders(orm, seed);
  const { id } = await documentService(orm).add(admin, {
    ...contractDocument(ana),
    visibility: "VISIBLE_TO_HR_ONLY",
  });

  await documentVisibilityService(orm).setVisibility(admin, {
    id,
    visibility: "VISIBLE_TO_HR_AND_EMPLOYEE",
  });

  expect(await opens(orm, asAna, id)).toBe(true);
  const lines = await employeeHistoryOf(orm, ana);
  expect(lines[0]?.changes).toEqual([
    expect.objectContaining({ field: "document", newLabel: "Ana Silva contract.pdf" }),
    expect.objectContaining({
      field: "documentVisibility",
      oldLabel: "VISIBLE_TO_HR_ONLY",
      newLabel: "VISIBLE_TO_HR_AND_EMPLOYEE",
    }),
  ]);
});

test("Ana cannot change who sees her own file", async ({ orm, seed }) => {
  const { ana, asAna, admin } = await documentReaders(orm, seed);
  const { id } = await documentService(orm).add(admin, {
    ...contractDocument(ana),
    visibility: "VISIBLE_TO_HR_AND_EMPLOYEE",
  });

  await expect(
    documentVisibilityService(orm).setVisibility(asAna, { id, visibility: "VISIBLE_TO_HR_ONLY" }),
  ).rejects.toMatchObject({ code: "FORBIDDEN" });
});

test("refuses a visibility of its own for a company file", async ({ orm, seed }) => {
  const { admin } = await documentReaders(orm, seed);
  const { id } = await documentService(orm).add(admin, handbookDocument());

  await expect(
    documentVisibilityService(orm).setVisibility(admin, { id, visibility: "VISIBLE_TO_HR_ONLY" }),
  ).rejects.toMatchObject({ code: "INVALID_INPUT" });
});

test("shows a manager the folders above a file shared with them, not the others", async ({
  orm,
  seed,
}) => {
  const { ana, asBen, admin } = await documentReaders(orm, seed);
  const hr = await hrHolder(orm, seed);
  await documentCategoryService(orm).setVisibility(hr, {
    key: "contract",
    visibility: "VISIBLE_TO_HR_ONLY",
  });
  const folders = documentFolderService(orm);
  const place = { employeeId: ana, category: "contract", parentId: null };
  const shown = await folders.create(admin, { ...place, name: "2026" });
  await folders.create(admin, { ...place, name: "Private" });
  await documentService(orm).add(admin, {
    ...contractDocument(ana),
    folderId: shown.id,
    visibility: "VISIBLE_TO_HR_AND_MANAGER",
  });

  const sections = await documentService(orm).listFor(asBen, ana);

  expect(folderNames(sections)).toEqual(["2026"]);
});

test("shows who only reads the folders holding a file they may open", async ({ orm, seed }) => {
  const { ana, asAna, admin } = await documentReaders(orm, seed);
  await documentCategoryService(orm).setVisibility(await hrHolder(orm, seed), {
    key: "contract",
    visibility: "VISIBLE_TO_HR_AND_EMPLOYEE",
  });
  const folders = documentFolderService(orm);
  const place = { employeeId: ana, category: "contract", parentId: null };
  const shared = await folders.create(admin, { ...place, name: "2026" });
  const secret = await folders.create(admin, { ...place, name: "Disciplinary" });
  await folders.create(admin, { ...place, name: "Empty" });
  const documents = documentService(orm);
  await documents.add(admin, { ...contractDocument(ana), folderId: shared.id });
  await documents.add(admin, {
    ...contractDocument(ana),
    folderId: secret.id,
    visibility: "VISIBLE_TO_HR_ONLY",
  });

  const listed = await documents.listFor(asAna, ana);

  expect(folderNames(listed)).toEqual(["2026"]);
});

test.for(["create", "update"] as const)(
  "shows who may %s documents the empty folders too",
  async (action, { orm, seed }) => {
    const { ana, ben, admin } = await documentReaders(orm, seed);
    await documentFolderService(orm).create(admin, {
      employeeId: ana,
      category: "contract",
      parentId: null,
      name: "Empty",
    });
    const filer = signedIn(orm, {
      employeeId: ben,
      grants: [
        { key: "employee.read.all", object: "employee", actions: ["read"], scope: "all" },
        { key: "document.all", object: "document", actions: ["read", action], scope: "all" },
      ],
    });

    const listed = await documentService(orm).listFor(filer, ana);

    expect(folderNames(listed)).toEqual(["Empty"]);
  },
);

test("offers no change to a folder shown only for a file shared inside it", async ({
  orm,
  seed,
}) => {
  const { ana, ben, admin } = await documentReaders(orm, seed);
  await documentCategoryService(orm).setVisibility(await hrHolder(orm, seed), {
    key: "contract",
    visibility: "VISIBLE_TO_HR_ONLY",
  });
  const folders = documentFolderService(orm);
  const folder = await folders.create(admin, {
    employeeId: ana,
    category: "contract",
    parentId: null,
    name: "2026",
  });
  const changesReports = signedIn(orm, {
    employeeId: ben,
    grants: [
      {
        key: "document.reports",
        object: "document",
        actions: ["read", "update", "delete"],
        scope: "direct_reports",
      },
    ],
  });

  expect((await folders.accessOf(changesReports))(folder)).toEqual({
    canUpdate: false,
    canDelete: false,
  });
  expect((await folders.accessOf(admin))(folder)).toEqual({ canUpdate: true, canDelete: true });
});

test("people lists someone whose only readable file is one shared from an HR-only category", async ({
  orm,
  seed,
}) => {
  const { ana, asBen, admin } = await documentReaders(orm, seed);
  await documentCategoryService(orm).setVisibility(await hrHolder(orm, seed), {
    key: "contract",
    visibility: "VISIBLE_TO_HR_ONLY",
  });
  const documents = documentService(orm);
  await documents.add(admin, {
    ...contractDocument(ana),
    visibility: "VISIBLE_TO_HR_AND_MANAGER",
  });

  const people = await documents.listPeople(asBen, {});

  expect(people.edges.map(({ node }) => node.employeeId)).toEqual([ana]);
});

async function opens(orm: Orm, ctx: SecurityContext, id: string): Promise<boolean> {
  return (await documentService(orm).readDownload(ctx, id)) !== null;
}

function folderNames(sections: DocumentSections | null): string[] | undefined {
  return sections?.categories.flatMap(({ folders }) => folders.map(({ name }) => name));
}
