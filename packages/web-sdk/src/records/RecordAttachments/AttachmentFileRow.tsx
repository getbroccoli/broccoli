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
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 p-3">
      <button
        type="button"
        title={file.name}
        onClick={onOpen}
        className="min-w-0 max-w-full truncate text-left font-medium underline underline-offset-4"
      >
        {file.name}
      </button>
      <span className="shrink-0 text-muted-foreground">{byteSizeText(file.sizeBytes)}</span>
      <span className="min-w-0 flex-1 truncate text-muted-foreground">
        {addedText(file.addedBy, file.addedAt)}
      </span>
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
