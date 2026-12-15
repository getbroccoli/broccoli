import { useState } from "react";

import { t } from "../../copy";
import { AttachmentList } from "./AttachmentList";
import type { RecordAttachmentFile } from "./AttachmentFileRow";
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
  if (openedId !== null && opened === null) setOpenedId(null);
  if (files.length === 0) {
    return <p className="text-sm text-muted-foreground">{t("attachments.empty")}</p>;
  }
  return (
    <>
      <AttachmentList
        files={files}
        hasNextPage={hasNextPage}
        onOpen={setOpenedId}
        onLoadMore={onLoadMore}
      />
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
