import type { DocumentVisibility } from "@/__generated__/graphql";
import { visibilityText } from "@/features/documents";
import type { HistoryChange } from "@/features/records";
import { t } from "@/i18n";

type LabelledChange = Pick<
  HistoryChange,
  "field" | "oldLabel" | "newLabel" | "oldHidden" | "newHidden"
>;

/**
 * A line about one of a person's documents as the words after its author, such as "added “Payslip.pdf”
 * to Payslips"; null for any other line, and for an older one that does not name its document.
 */
export function documentChangeSentence(changes: readonly LabelledChange[]): string | null {
  const changeOf = (field: string) => changes.find((change) => change.field === field);
  const document = changeOf("document");
  if (!document) return null;
  if (document.oldHidden || document.newHidden) return hiddenSentence(document);

  const { oldLabel: oldName, newLabel: name } = document;
  const category = changeOf("documentCategory");
  if (!oldName) {
    return t("people.history.document.added", {
      name: name ?? "",
      category: category?.newLabel ?? "",
    });
  }
  if (!name) {
    return t("people.history.document.deleted", {
      name: oldName,
      category: category?.oldLabel ?? "",
    });
  }
  const visibility = changeOf("documentVisibility");
  if (visibility) {
    return t("people.history.document.visibilityChanged", {
      name,
      from: visibilityText((visibility.oldLabel ?? null) as DocumentVisibility | null),
      to: visibilityText((visibility.newLabel ?? null) as DocumentVisibility | null),
    });
  }
  const folder = changeOf("documentFolder");
  if (!category && !folder) return t("people.history.document.renamed", { from: oldName, name });
  return movedSentence(name, category, folder);
}

function hiddenSentence({ oldHidden, newHidden }: LabelledChange): string {
  if (!oldHidden) return t("people.history.document.hiddenAdded");
  return t(
    newHidden ? "people.history.document.hiddenChanged" : "people.history.document.hiddenDeleted",
  );
}

/** A folder's line names the category for its top level, so only a folder entered adds to a category's. */
function movedSentence(
  name: string,
  category: LabelledChange | undefined,
  folder: LabelledChange | undefined,
): string {
  const place = category ?? folder;
  if (!place?.oldLabel || !place.newLabel) {
    return t("people.history.document.movedToHidden", { name });
  }
  const to =
    category && folder?.newLabel ? `${place.newLabel} › ${folder.newLabel}` : place.newLabel;
  return t("people.history.document.moved", { name, from: place.oldLabel, to });
}
