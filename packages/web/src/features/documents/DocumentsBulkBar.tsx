import { BulkBar, Button } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

import { bulkOffer, type OwnedDocument } from "./documentsBulk";

type Props = {
  selected: readonly OwnedDocument[];
  onMove: () => void;
  onDelete: () => void;
  onClear: () => void;
};

/** The bar shown while documents are selected: Move and Delete, and why one of them is held back. */
export function DocumentsBulkBar({ selected, onMove, onDelete, onClear }: Props) {
  const offer = bulkOffer(selected);
  const reasons = [
    offer.move === "notAll" && t("documents.bulk.notAllMove"),
    offer.move === "severalPeople" && t("documents.bulk.severalPeople"),
    offer.delete === "notAll" && t("documents.bulk.notAllDelete"),
  ].filter((reason) => reason !== false);
  return (
    <BulkBar
      count={selected.length}
      actions={
        <>
          {offer.move && (
            <Button size="sm" variant="outline" disabled={offer.move !== "ready"} onClick={onMove}>
              {t("documents.row.move")}
            </Button>
          )}
          {offer.delete && (
            <Button
              size="sm"
              variant="destructive"
              disabled={offer.delete !== "ready"}
              onClick={onDelete}
            >
              {t("documents.row.delete")}
            </Button>
          )}
          {reasons.length > 0 && (
            <span className="text-xs text-muted-foreground" role="status">
              {reasons.join(" ")}
            </span>
          )}
        </>
      }
      onClear={onClear}
    />
  );
}
