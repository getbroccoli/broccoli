import { z } from "zod";

import { fileDownload, type FileOperation, fileUpload, imageDownloadOf } from "../../core/files";
import type { ImportServices } from "./app";
import { parseStaffFileName } from "./domain";
import { MAX_STAFF_FILE_BYTES, STAFF_FILES_PER_MINUTE } from "./http";

/** Adding a staff file to Setup's import and downloading an imported photo, as an agent runs it. */
export function importFileOperations({ files, reads }: ImportServices): FileOperation[] {
  return [
    fileUpload({
      name: "imports.addFile",
      kind: "write",
      description:
        "Uploads a staff list, a CSV or Excel spreadsheet or a PDF file, to Setup's import of people, while that import is open. Then read import to see how its mapping goes.",
      values: z.strictObject({}),
      returns: "sourceId",
      maxBytes: MAX_STAFF_FILE_BYTES,
      runsPerMinute: STAFF_FILES_PER_MINUTE,
      run: async (ctx, _values, file) => ({
        sourceId: await files.uploadFile(ctx, {
          name: parseStaffFileName(file.name),
          bytes: file.bytes,
        }),
      }),
    }),
    fileDownload({
      name: "imports.downloadPhoto",
      description:
        "Downloads the photo of a person in Setup's import. fileId is the last part of its photo's address.",
      values: z.strictObject({ fileId: z.uuid() }),
      run: async (ctx, { fileId }) =>
        imageDownloadOf("photo", await reads.readImportPhoto(ctx, fileId)),
    }),
  ];
}
