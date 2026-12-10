import type { RecordAttachmentsQuery } from "../../__generated__/graphql";
import { t } from "../../copy";
import { byteSizeText, dayMonthYear } from "../../format";
import { Button } from "../../ui";

/** One attachment already stored: its link, size and who added it, with Delete to a viewer who may change it. */
type File = RecordAttachmentsQuery["recordAttachments"]["attachments"]["edges"][number]["node"];

type Props = {
  file: File;
  canChange: boolean;
  onDelete: () => void;
};

/** A stored attachment as a list row, opening as a download. */
export function AttachmentFileRow({ file, canChange, onDelete }: Props) {
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 p-3">
      <a
        href={file.url}
        download={file.name}
        title={file.name}
        className="min-w-0 max-w-full truncate font-medium underline underline-offset-4"
      >
        {file.name}
      </a>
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

/** Who added a file and when, in one sentence. */
function addedText(addedBy: { kind: string; email: string | null }, addedAt: string): string {
  const name =
    addedBy.kind === "BROCCOLI_ITSELF"
      ? t("attachments.broccoli")
      : (addedBy.email ?? t("attachments.someone"));
  return t("attachments.addedBy", { name, date: dayMonthYear(addedAt.slice(0, 10)) });
}
