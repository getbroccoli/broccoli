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

import { type DocumentCategoryChoice, type DocumentRow } from "./cache";
import { DeleteDocumentDialog } from "./DeleteDocumentDialog";
import { MoveDocumentDialog } from "./MoveDocumentDialog";
import { RenameDocumentDialog } from "./RenameDocumentDialog";

type Props = {
  employeeId: string;
  /** The employee whose document it is, named in the delete confirmation. */
  employeeName: string;
  document: DocumentRow;
  categories: readonly DocumentCategoryChoice[];
};

/** A document's row menu: Rename and Move when the viewer may update it, Delete when it may go. */
export function DocumentMenu({ employeeId, employeeName, document, categories }: Props) {
  const [renaming, setRenaming] = useState(false);
  const [moving, setMoving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const { canUpdate, canDelete } = document.access;
  if (!canUpdate && !canDelete) return null;

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="ghost"
              size="icon-xs"
              className="ml-auto"
              aria-label={t("documents.row.menu")}
            />
          }
        >
          <DotsThree weight="bold" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-auto max-w-80">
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
          {canDelete && (
            <DropdownMenuItem variant="destructive" onClick={() => setDeleting(true)}>
              {t("documents.row.delete")}
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      {renaming && (
        <RenameDocumentDialog
          employeeId={employeeId}
          document={document}
          onClose={() => setRenaming(false)}
        />
      )}
      {moving && (
        <MoveDocumentDialog
          employeeId={employeeId}
          document={document}
          categories={categories}
          onClose={() => setMoving(false)}
        />
      )}
      {deleting && (
        <DeleteDocumentDialog
          employeeId={employeeId}
          employeeName={employeeName}
          document={document}
          onClose={() => setDeleting(false)}
        />
      )}
    </>
  );
}
