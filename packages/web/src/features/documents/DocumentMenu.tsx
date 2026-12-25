import { DotsThree } from "@phosphor-icons/react";
import { useState } from "react";
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

import { type DocumentSubject, type DocumentRow } from "./cache";
import { DeleteDocumentDialog } from "./DeleteDocumentDialog";
import { DocumentLabelsDialog } from "./DocumentLabelsDialog";
import { DocumentVisibilityDialog } from "./DocumentVisibilityDialog";
import { MoveDocumentDialog } from "./MoveDocumentDialog";
import { RenameDocumentDialog } from "./RenameDocumentDialog";

type Props = {
  employee: DocumentSubject;
  document: DocumentRow;
  /** Opens the preview; left out where the preview is already open. */
  onOpen?: () => void;
  /** The trigger's size; the preview's header matches its close button. */
  triggerSize?: "icon-xs" | "icon-sm";
};

/**
 * A document's menu: Open and Download, Rename, Move and Labels when the viewer may update it, Who can
 * see it when they decide that, Delete when it may go.
 */
export function DocumentMenu({ employee, document, onOpen, triggerSize = "icon-xs" }: Props) {
  const [renaming, setRenaming] = useState(false);
  const [moving, setMoving] = useState(false);
  const [labelling, setLabelling] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const { canUpdate, canDelete } = document.access;

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="ghost"
              size={triggerSize}
              className="ml-auto"
              aria-label={t("documents.row.menu", { name: document.name })}
            />
          }
        >
          <DotsThree weight="bold" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-auto max-w-80">
          {onOpen && (
            <DropdownMenuItem onClick={onOpen}>{t("documents.row.open")}</DropdownMenuItem>
          )}
          <DropdownMenuItem render={<a href={document.url} download={document.name} />}>
            {t("documents.row.download")}
          </DropdownMenuItem>
          {canUpdate && (
            <DropdownMenuItem onClick={() => setRenaming(true)}>
              {t("documents.row.rename")}
            </DropdownMenuItem>
          )}
          {canUpdate && (
            <DropdownMenuItem onClick={() => setMoving(true)}>
              {t("documents.row.move")}
            </DropdownMenuItem>
          )}
          {canUpdate && (
            <DropdownMenuItem onClick={() => setLabelling(true)}>
              {t("documents.row.labels")}
            </DropdownMenuItem>
          )}
          {employee && document.canChangeVisibility && (
            <DropdownMenuItem onClick={() => setSharing(true)}>
              {t("documents.row.visibility")}
            </DropdownMenuItem>
          )}
          {canDelete && (
            <DropdownMenuItem variant="destructive" onClick={() => setDeleting(true)}>
              {t("documents.row.delete")}
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      {renaming && (
        <RenameDocumentDialog
          employee={employee}
          document={document}
          onClose={() => setRenaming(false)}
        />
      )}
      {moving && (
        <MoveDocumentDialog
          employee={employee}
          document={document}
          onClose={() => setMoving(false)}
        />
      )}
      {labelling && (
        <DocumentLabelsDialog document={document} onClose={() => setLabelling(false)} />
      )}
      {sharing && employee && (
        <DocumentVisibilityDialog
          employee={employee}
          document={document}
          onClose={() => setSharing(false)}
        />
      )}
      {deleting && (
        <DeleteDocumentDialog
          employee={employee}
          document={document}
          onClose={() => setDeleting(false)}
        />
      )}
    </>
  );
}
