import { useState } from "react";

import type { OwnedDocument } from "./documentsBulk";
import { DeleteDocumentDialog } from "./DeleteDocumentDialog";
import { DocumentsBulkBar } from "./DocumentsBulkBar";
import { MoveDocumentDialog } from "./MoveDocumentDialog";

/**
 * Selecting a table's documents to move or delete together. Only documents on screen count as
 * selected, so nothing out of sight changes. `ownedOf` answers null for a row that is no document;
 * `disabled` holds the checkboxes while the rows are an earlier answer's.
 */
export function useDocumentsBulk<Row>(
  rows: readonly Row[],
  ownedOf: (row: Row) => OwnedDocument | null,
  disabled = false,
) {
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  // What an open dialog changes, kept as its documents leave the list one by one.
  const [changing, setChanging] = useState<Changing | null>(null);
  const selected = rows
    .map(ownedOf)
    .filter((owned) => owned !== null)
    .filter((owned) => picked.has(owned.document.id) && isChangeable(owned));
  const unpick = (id: string) =>
    setPicked((current) => new Set([...current].filter((each) => each !== id)));
  const close = () => setChanging(null);

  return {
    selection: {
      selectedIds: new Set(selected.map(({ document }) => document.id)),
      onChange: setPicked,
      disabled,
      canSelect: (row: Row) => {
        const owned = ownedOf(row);
        return owned !== null && isChangeable(owned);
      },
      rowLabel: (row: Row) => ownedOf(row)?.document.name ?? "",
    },
    bar: (
      <DocumentsBulkBar
        selected={selected}
        onMove={() => setChanging({ action: "move", documents: selected })}
        onDelete={() => setChanging({ action: "delete", documents: selected })}
        onClear={() => setPicked(new Set())}
      />
    ),
    dialog: changing && (
      <>
        {changing.action === "move" && (
          <MoveDocumentDialog
            employee={changing.documents[0]!.employee}
            documents={changing.documents.map(({ document }) => document)}
            onMoved={unpick}
            onClose={close}
          />
        )}
        {changing.action === "delete" && (
          <DeleteDocumentDialog documents={changing.documents} onDeleted={unpick} onClose={close} />
        )}
      </>
    ),
  };
}

type Changing = { action: "move" | "delete"; documents: readonly OwnedDocument[] };

function isChangeable({ document: { access } }: OwnedDocument): boolean {
  return access.canUpdate || access.canDelete;
}
