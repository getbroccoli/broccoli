import { t } from "../../copy";
import { Button } from "../../ui";
import { AttachmentFileRow, type RecordAttachmentFile } from "./AttachmentFileRow";

type Props = {
  files: readonly RecordAttachmentFile[];
  canChange: boolean;
  hasNextPage: boolean;
  loadingMore: boolean;
  onOpen: (id: string) => void;
  onDelete: (id: string) => void;
  onLoadMore: () => void;
};

/** A record's stored attachments and Show more, each name opening its preview for any viewer. */
export function AttachmentList({
  files,
  canChange,
  hasNextPage,
  loadingMore,
  onOpen,
  onDelete,
  onLoadMore,
}: Props) {
  return (
    <>
      {files.length > 0 && (
        <ul className="flex flex-col divide-y overflow-hidden rounded-xl border bg-card text-sm">
          {files.map((file) => (
            <AttachmentFileRow
              key={file.id}
              file={file}
              onOpen={() => onOpen(file.id)}
              onDelete={canChange ? () => onDelete(file.id) : undefined}
            />
          ))}
        </ul>
      )}
      {hasNextPage && (
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="self-start"
          disabled={loadingMore}
          onClick={onLoadMore}
        >
          {t("attachments.more")}
        </Button>
      )}
    </>
  );
}
