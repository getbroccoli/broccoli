import { z } from "zod";
import { ApplicationError } from "@getbroccoli/sdk";

import {
  fileDownload,
  type FileOperation,
  fileUpload,
  MAX_UPLOADED_FILE_BYTES,
} from "../../core/files";
import type { DocumentService } from "./app";
import { EMPLOYEE_DOCUMENT_VISIBILITIES } from "./domain";
import { documentAnswerOf } from "./http";

/** Uploading and downloading an employee's or the company's documents, as an agent runs it. */
export function documentFileOperations(documents: DocumentService): FileOperation[] {
  return [
    fileUpload({
      name: "documents.upload",
      kind: "write",
      description:
        "Adds a document to an employee's documents, or to the company's without employeeId. visibility is for an employee's document; without it the category decides.",
      values: uploadValues,
      returns: "document { id employeeId category folderId name sizeBytes mimeType addedAt }",
      maxBytes: MAX_UPLOADED_FILE_BYTES,
      authorize: (ctx, values, fileName) => documents.authorizeAdd(ctx, uploadOf(values, fileName)),
      run: async (ctx, values, { name, bytes }) => ({
        document: documentAnswerOf(await documents.add(ctx, { ...uploadOf(values, name), bytes })),
      }),
    }),
    fileDownload({
      name: "documents.download",
      description: "Downloads a document. documentList and companyDocuments list their ids.",
      values: z.strictObject({ documentId: z.string().min(1) }),
      run: async (ctx, { documentId }) => {
        const file = await documents.readDownload(ctx, documentId);
        if (!file) throw new ApplicationError("NOT_FOUND", "Document not found.");
        return file;
      },
    }),
  ];
}

const uploadValues = z.strictObject({
  category: z.string().min(1),
  employeeId: z.uuid().optional(),
  name: z.string().optional().describe("The document's name; without it, the file's."),
  folderId: z.string().min(1).optional(),
  visibility: z.enum(EMPLOYEE_DOCUMENT_VISIBILITIES).optional(),
});

function uploadOf(values: z.infer<typeof uploadValues>, fileName: string) {
  return { ...values, employeeId: values.employeeId ?? null, fileName };
}
