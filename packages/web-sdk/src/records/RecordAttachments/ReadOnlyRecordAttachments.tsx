import { useState } from "react";

import { t } from "../../copy";
import { Button } from "../../ui";
import { AttachmentFileRow, type RecordAttachmentFile } from "./AttachmentFileRow";
import { AttachmentPreviewSheet } from "./AttachmentPreviewSheet";

type Props = {
  files: readonly RecordAttachmentFile[];
  hasNextPage: boolean;
  onLoadMore: () => void;
};

/**
 * A record's attachments as a viewer who may only read it sees them: each name opens its preview,
 * and no upload or delete shows.
 */
export function ReadOnlyRecordAttachments({ files, hasNextPage, onLoadMore }: Props) {
  const [openedId, setOpenedId] = useState<string | null>(null);
  const opened = files.find(({ id }) => id === openedId) ?? null;
  if (files.length === 0) {
    return <p className="text-sm text-muted-foreground">{t("attachments.empty")}</p>;
  }
  return (
    <>
      <ul className="flex flex-col divide-y overflow-hidden rounded-xl border bg-card text-sm">
        {files.map((file) => (
          <AttachmentFileRow key={file.id} file={file} onOpen={() => setOpenedId(file.id)} />
        ))}
      </ul>
      {hasNextPage && (
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="self-start"
          onClick={onLoadMore}
        >
          {t("attachments.more")}
        </Button>
      )}
      {opened && (
        <AttachmentPreviewSheet
          file={opened}
          attachments={files}
          onClose={() => setOpenedId(null)}
        />
      )}
    </>
  );
}
