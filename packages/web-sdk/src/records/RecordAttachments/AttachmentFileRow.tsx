import { File as FileIcon } from "@phosphor-icons/react";

import { addedText } from "./addedText";
import type { RecordAttachmentsQuery } from "../../__generated__/graphql";
import { t } from "../../copy";
import { byteSizeText } from "../../format";
import { Button } from "../../ui";

/** One attachment already stored: its name, size and who added it, with Delete to a viewer who may change it. */
type File = RecordAttachmentsQuery["recordAttachments"]["attachments"]["edges"][number]["node"];

type Props = {
  file: File;
  canChange: boolean;
  onOpen: () => void;
  onDelete: () => void;
};

/** A stored attachment as a list row; its name opens the preview. */
export function AttachmentFileRow({ file, canChange, onOpen, onDelete }: Props) {
  return (
    <li className="flex items-center gap-2.5 px-3 py-2.5">
      <FileMark />
      <div className="min-w-0 flex-1">
        <button
          type="button"
          title={file.name}
          onClick={onOpen}
          className="block max-w-full truncate text-left font-medium underline-offset-4 hover:underline"
        >
          {file.name}
        </button>
        <p className="truncate text-[12.5px] text-muted-foreground">
          {byteSizeText(file.sizeBytes)} · {addedText(file.addedBy, file.addedAt)}
        </p>
      </div>
      {canChange && (
        <Button
          type="button"
          size="sm"
          variant="ghost"
          aria-label={t("attachments.deleteFile", { name: file.name })}
          onClick={onDelete}
        >
          {t("attachments.delete")}
        </Button>
      )}
    </li>
  );
}

/** The file icon on a muted square that starts each attachment row, stored or uploading. */
export function FileMark() {
  return (
    <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
      <FileIcon aria-hidden size={16} />
    </span>
  );
}
