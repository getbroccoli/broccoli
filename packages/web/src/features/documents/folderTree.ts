import type { FilterChip } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

/** A folder as the tree needs it: where it sits and what it is called. */
type TreeFolder = { id: string; name: string; parentId: string | null };

/** Where a section is open: its root when no category, else a category and maybe a folder in it. */
export type DocumentPlace = { category?: string; folder?: string };

/** The open place and the search in it, which the page keeps in its URL so Back returns to it. */
export type FolderLocation = DocumentPlace & {
  q?: string;
  filter: FilterChip[];
  /** Whether the search looks in every folder of the section, not only from the open one down. */
  everywhere: boolean;
};

/** Where a section opens: its root, searching for nothing. */
export const SECTION_ROOT: FolderLocation = { filter: [], everywhere: false };

/** A place a document or folder can go, as a picker lists it: indented under its parent. */
export type PlaceOption = {
  category: string;
  /** Null for the category's top level. */
  folderId: string | null;
  name: string;
  /** Its name after those of the places it is in, such as "Payslips › 2026". */
  path: string;
  /** 0 for a category, 1 for its top-level folders, and so on. */
  depth: number;
};

/** The folders directly in a parent, or at the top level for null, by name. */
export function foldersIn<Folder extends TreeFolder>(
  folders: readonly Folder[],
  parentId: string | null,
): Folder[] {
  return folders
    .filter((folder) => folder.parentId === parentId)
    .toSorted((one, other) => one.name.localeCompare(other.name));
}

/** The folder's id and the ids of every folder below it. */
export function folderBranch(folders: readonly TreeFolder[], folderId: string): Set<string> {
  const branch = new Set([folderId]);
  for (let grew = true; grew;) {
    grew = false;
    for (const { id, parentId } of folders) {
      if (parentId && branch.has(parentId) && !branch.has(id)) {
        branch.add(id);
        grew = true;
      }
    }
  }
  return branch;
}

/** The folders from the top level down to this one; empty when it is not among them. */
export function folderPath<Folder extends TreeFolder>(
  folders: readonly Folder[],
  folderId: string | undefined,
): Folder[] {
  const path: Folder[] = [];
  for (let id = folderId; id;) {
    const folder = folders.find((candidate) => candidate.id === id);
    if (!folder || path.includes(folder)) break;
    path.unshift(folder);
    id = folder.parentId ?? undefined;
  }
  return path;
}

type TreeSection = {
  category: { key: string; name: string; general?: boolean };
  folders: readonly TreeFolder[];
};

/**
 * Every category offered and its folders, depth first, as a picker lists the places to go; in a
 * company without categories, the top level is "No folder".
 */
export function placeOptions(offered: readonly TreeSection[]): PlaceOption[] {
  return offered.flatMap(({ category, folders }) => {
    const below = (parentId: string | null, parentPath: string, depth: number): PlaceOption[] =>
      foldersIn(folders, parentId).flatMap(({ id, name }) => {
        const path = `${parentPath}${name}`;
        return [
          { category: category.key, folderId: id, name, path, depth },
          ...below(id, `${path} › `, depth + 1),
        ];
      });
    const top = category.general ? t("documents.folders.none") : category.name;
    return [
      { category: category.key, folderId: null, name: top, path: top, depth: 0 },
      ...below(null, category.general ? "" : `${top} › `, 1),
    ];
  });
}

/** A place as one string, for a select's value and a radio's. */
export function placeKey({ category, folderId }: Pick<PlaceOption, "category" | "folderId">) {
  return `${category}/${folderId ?? ""}`;
}

/**
 * The place an add starts at: the open folder, else its category's top level (the folder may be
 * gone), else the first place; undefined when there is none.
 */
export function startPlaceKey(
  options: readonly PlaceOption[],
  place: DocumentPlace,
): string | undefined {
  const keys = new Set(options.map(placeKey));
  const opened = placeKey({ category: place.category ?? "", folderId: place.folder ?? null });
  const top = placeKey({ category: place.category ?? "", folderId: null });
  return [opened, top].find((key) => keys.has(key)) ?? (options[0] && placeKey(options[0]));
}
