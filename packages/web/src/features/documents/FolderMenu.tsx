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

import type { DocumentCategorySection, DocumentFolderRow } from "./cache";
import { DeleteFolderDialog } from "./DeleteFolderDialog";
import { FolderNameDialog } from "./FolderNameDialog";
import { MoveFolderDialog } from "./MoveFolderDialog";

type Props = {
  /** Every category listed, the folder's own among them. */
  sections: readonly DocumentCategorySection[];
  section: DocumentCategorySection;
  folder: DocumentFolderRow;
  onOpen: () => void;
};

/** A folder's row menu: Open, then Rename and Move when the viewer may change it, Delete when it may go. */
export function FolderMenu({ sections, section, folder, onOpen }: Props) {
  const [dialog, setDialog] = useState<"rename" | "move" | "delete" | null>(null);
  const { canUpdate, canDelete } = folder.access;
  const close = () => setDialog(null);

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="ghost"
              size="icon-xs"
              className="ml-auto"
              aria-label={t("documents.row.menu", { name: folder.name })}
            />
          }
        >
          <DotsThree weight="bold" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-auto max-w-80">
          <DropdownMenuItem onClick={onOpen}>{t("documents.row.open")}</DropdownMenuItem>
          {canUpdate && (
            <DropdownMenuItem onClick={() => setDialog("rename")}>
              {t("documents.row.rename")}
            </DropdownMenuItem>
          )}
          {canUpdate && (
            <DropdownMenuItem onClick={() => setDialog("move")}>
              {t("documents.row.move")}
            </DropdownMenuItem>
          )}
          {canDelete && (
            <DropdownMenuItem variant="destructive" onClick={() => setDialog("delete")}>
              {t("documents.row.delete")}
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      {dialog === "rename" && <FolderNameDialog rename={folder} onClose={close} />}
      {dialog === "move" && (
        <MoveFolderDialog sections={sections} section={section} folder={folder} onClose={close} />
      )}
      {dialog === "delete" && (
        <DeleteFolderDialog section={section} folder={folder} onClose={close} />
      )}
    </>
  );
}
