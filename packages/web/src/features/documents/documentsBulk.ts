import { type MessageKey, t } from "@/i18n";

import type { DocumentRow, DocumentSubject } from "./cache";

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

/** Why a change stopped short: how many of several it left out, then the reason; null when it did not. */
export function leftOutText(
  key: MessageKey,
  { left, total }: { left: number; total: number },
  reason: string | null,
): string | null {
  if (!reason || total === 1) return reason;
  return `${t(key, { left: String(left), total: String(total) })} ${reason}`;
}
