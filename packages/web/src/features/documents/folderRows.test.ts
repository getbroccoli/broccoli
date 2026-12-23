import { expect, it } from "vitest";

import type { DocumentCategorySection } from "./cache";
import { documentFilterOf } from "./documentFilter";
import { folderView } from "./folderRows";

const BY_NAME = { key: "name", direction: "asc" } as const;

function section(name: string, folders: object[], documents: object[]) {
  return {
    category: { key: name.toLowerCase(), name, sensitive: false },
    canAdd: true,
    folders,
    documents: documents.map((document) => ({
      sizeBytes: 1,
      addedAt: "2026-12-01",
      labels: [],
      ...document,
    })),
  } as unknown as DocumentCategorySection;
}

const payslips = section(
  "Payslips",
  [
    { id: "2026", name: "2026", parentId: null },
    { id: "q1", name: "Q1", parentId: "2026" },
  ],
  [
    { id: "a", name: "December payslip", folderId: "2026" },
    { id: "b", name: "January payslip", folderId: "q1" },
    { id: "c", name: "Old payslip", folderId: null },
  ],
);
const contracts = section(
  "Contracts",
  [],
  [{ id: "d", name: "Contract payslip note", folderId: null }],
);
const sections = [payslips, contracts];

function names(view: ReturnType<typeof folderView>) {
  return view.rows.map((row) =>
    row.kind === "document"
      ? `${row.document.name} (${row.path})`
      : row.kind === "folder"
        ? `${row.folder.name}/${row.path && ` (${row.path})`}`
        : `${row.section.category.name}/`,
  );
}

it("lists a folder's subfolders, then the documents directly in it", () => {
  const view = folderView({
    sections,
    place: { category: "payslips", folder: "2026" },
    query: "",
    everywhere: false,
    sort: BY_NAME,
  });

  expect(names(view)).toEqual(["Q1/", "December payslip ()"]);
});

it("searches the open folder and the folders below it, naming where each result is", () => {
  const view = folderView({
    sections,
    place: { category: "payslips", folder: "2026" },
    query: "PAYSLIP",
    everywhere: false,
    sort: BY_NAME,
  });

  expect(names(view)).toEqual([
    "December payslip (Payslips › 2026)",
    "January payslip (Payslips › 2026 › Q1)",
  ]);
});

it("searches every category when asked to look everywhere", () => {
  const view = folderView({
    sections,
    place: { category: "payslips", folder: "q1" },
    query: "payslip",
    everywhere: true,
    sort: BY_NAME,
  });

  expect(names(view)).toEqual([
    "Payslips/",
    "Contract payslip note (Contracts)",
    "December payslip (Payslips › 2026)",
    "January payslip (Payslips › 2026 › Q1)",
    "Old payslip (Payslips)",
  ]);
});

it("finds folders by name below the open one, before the documents", () => {
  const find = (query: string, folder?: string) =>
    names(
      folderView({
        sections,
        place: { category: "payslips", folder },
        query,
        everywhere: false,
        sort: BY_NAME,
      }),
    );

  expect(find("q1")).toEqual(["Q1/ (Payslips › 2026)"]);
  expect(find("2026", "2026")).toEqual([]);
});

it("opens on the folders when the company keeps documents without categories", () => {
  const files = section(
    "Employee files",
    [{ id: "letters", name: "Letters", parentId: null }],
    [
      { id: "a", name: "Offer", folderId: null },
      { id: "b", name: "Offer extension", folderId: "letters" },
    ],
  );
  files.category.general = true;
  const at = { sections: [files], place: {}, everywhere: false, sort: BY_NAME };

  expect(names(folderView({ ...at, query: "" }))).toEqual(["Letters/", "Offer ()"]);
  expect(names(folderView({ ...at, query: "offer" }))).toEqual([
    "Offer ()",
    "Offer extension (Letters)",
  ]);
});

it("names the first category like any other once there are more", () => {
  const files = section("Employee files", [], [{ id: "a", name: "Offer", folderId: null }]);
  files.category.general = true;
  const at = { sections: [files, contracts], everywhere: false, sort: BY_NAME };

  expect(names(folderView({ ...at, place: {}, query: "f" }))).toEqual([
    "Employee files/",
    "Offer (Employee files)",
  ]);
  const opened = folderView({ ...at, place: { category: "employee files" }, query: "" });
  expect(opened.category?.name).toBe("Employee files");
});

it("finds the documents with a label in the open folder and below it", () => {
  const letters = section(
    "Letters",
    [{ id: "2026", name: "2026", parentId: null }],
    [
      { id: "a", name: "Offer", folderId: null },
      { id: "b", name: "Extension", folderId: "2026", labels: [{ id: "probation" }] },
    ],
  );
  const view = folderView({
    sections: [letters],
    place: { category: "letters" },
    query: "",
    filter: documentFilterOf([{ field: "labels", operator: "isAnyOf", value: ["probation"] }]),
    everywhere: false,
    sort: BY_NAME,
  });

  expect(names(view)).toEqual(["Extension (Letters › 2026)"]);
});
