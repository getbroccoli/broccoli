import { t } from "@/i18n";

import type { DocumentRow, DocumentSubject } from "./cache";
import { documentsText } from "./folderRows";

/** A document and whose it is: an employee's, or null for the company's. */
export type OwnedDocument = { employee: DocumentSubject; document: DocumentRow };

/** Ready to run, or why it is held back; undefined when the viewer may do it with none of them. */
type Offer<Held extends string> = "ready" | "notAll" | Held | undefined;

/** What the bar offers for the selected documents. */
export function bulkOffer(selected: readonly OwnedDocument[]): {
  move: Offer<"severalPeople">;
  delete: Offer<never>;
} {
  const offerOf = (allowed: (document: DocumentRow) => boolean): Offer<never> => {
    const count = selected.filter(({ document }) => allowed(document)).length;
    if (count === 0) return undefined;
    return count === selected.length ? "ready" : "notAll";
  };
  const move = offerOf(({ access }) => access.canUpdate);
  // A folder holds one person's documents, so no place takes those of several.
  const owners = new Set(selected.map(({ employee }) => employee?.id));
  return {
    move: move === "ready" && owners.size > 1 ? "severalPeople" : move,
    delete: offerOf(({ access }) => access.canDelete),
  };
}

/** Whose documents a delete takes away, and that it is for good. */
export function deleteBody(documents: readonly OwnedDocument[]): string {
  const [first] = documents;
  if (documents.length === 1) {
    return first?.employee
      ? t("documents.delete.body", { employee: first.employee.firstName })
      : t("documents.delete.companyBody");
  }
  const names = new Map(
    documents.flatMap(({ employee }) =>
      employee ? [[employee.id, `${employee.firstName} ${employee.lastName}`]] : [],
    ),
  );
  const lost = t("documents.delete.bodySeveral");
  if (names.size === 0) return lost;
  const owners = namesOrCount([...names.values()], (count) =>
    t("documents.delete.manyOwners", { count: String(count) }),
  );
  return `${t("documents.delete.owners", { owners })} ${lost}`;
}

/** Which documents a delete of several left behind, and why. */
export function leftUndeletedText(
  left: readonly Pick<DocumentRow, "name">[],
  reason: string,
): string {
  const documents = namesOrCount(
    left.map(({ name }) => name),
    documentsText,
  );
  return `${t("documents.delete.leftOut", { documents })} ${reason}`;
}

/** Why a move stopped short: how many of several stayed, then the reason; null when it did not. */
export function leftUnmovedText(
  { left, total }: { left: number; total: number },
  reason: string | null,
): string | null {
  if (!reason || total === 1) return reason;
  return `${t("documents.move.leftOut", { left: String(left), total: String(total) })} ${reason}`;
}

const NAMED_AT_MOST = 3;

/** Up to three names as a sentence lists them, or how many there are. */
function namesOrCount(names: readonly string[], countText: (count: number) => string): string {
  return names.length > NAMED_AT_MOST ? countText(names.length) : AND.format(names);
}

const AND = new Intl.ListFormat("en-GB", { type: "conjunction" });
