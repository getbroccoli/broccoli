import type { DepartmentCreateInput, DepartmentUpdateInput } from "@/__generated__/graphql";
import { t } from "@/i18n";

/** The stack's values: only the name typed. */
export type DepartmentDraft = { name: string };

/** A department as saved. */
export type SavedDepartment = { id: string; name: string };

/** The update input with only what changed; null when nothing changed. */
export function departmentUpdateInput(
  saved: SavedDepartment,
  draft: DepartmentDraft,
): DepartmentUpdateInput | null {
  if (draft.name.trim() === saved.name) return null;
  return { id: saved.id, name: draft.name };
}

/** The create input. */
export function departmentCreateInput(draft: DepartmentDraft): DepartmentCreateInput {
  return { name: draft.name };
}

/** The footer's save line; null when nothing changed, or a new department has no name yet. saved null: a new department. */
export function saveLine({
  saved,
  draft,
}: {
  saved: { name: string } | null;
  draft: DepartmentDraft;
}): string | null {
  const name = draft.name.trim();
  if (!saved) return name ? t("settings.departments.saveLine.added", { name }) : null;
  if (name === saved.name) return null;
  return t("settings.departments.saveLine.renamed", { from: saved.name, to: name });
}
