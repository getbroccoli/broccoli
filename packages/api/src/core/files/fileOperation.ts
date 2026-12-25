import type { z } from "zod";
import { ApplicationError } from "@getbroccoli/sdk";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import type { StoredFile } from "./app";
import { NOT_COPIED_MESSAGE } from "./domain";

/** One thing a person does with a file in the app, as their agent finds and runs it. */
export type FileOperation = FileUploadOperation | FileDownloadOperation;

export interface FileUploadOperation<Values = unknown> extends NamedFileOperation<Values> {
  source: "file_upload";
  kind: "read" | "write";
  /** What the answer holds, as the agent reads it, such as `attachment { id name }`. */
  returns: string;
  maxBytes: number;
  /** The web route's own limit, where it has one; operations of one module share the count. */
  runsPerMinute?: number;
  /** The web route's check before the body, where it has one. */
  authorize?(ctx: SecurityContext, values: Values, fileName: string): Promise<void>;
  run(ctx: SecurityContext, values: Values, file: OperationFile): Promise<unknown>;
}

export interface FileDownloadOperation<Values = unknown> extends NamedFileOperation<Values> {
  source: "file_download";
  kind: "read";
  run(ctx: SecurityContext, values: Values): Promise<DownloadedFile>;
}

export interface OperationFile {
  /** As the agent named it; the service checks it. */
  name: string;
  bytes: Buffer;
}

export interface DownloadedFile {
  name: string;
  mimeType: string;
  content: Buffer;
}

/** An upload whose `run` and `authorize` get the values its schema parsed. */
export function fileUpload<Values>(
  operation: Omit<FileUploadOperation<Values>, "source">,
): FileUploadOperation {
  return { source: "file_upload", ...operation };
}

/** A download whose `run` gets the values its schema parsed. */
export function fileDownload<Values>(
  operation: Omit<FileDownloadOperation<Values>, "source" | "kind">,
): FileDownloadOperation {
  return { source: "file_download", kind: "read", ...operation };
}

/** A stored image as a download, named after its format, such as `avatar.webp`; refuses a missing one. */
export function imageDownloadOf(name: string, image: StoredFile | null): DownloadedFile {
  if (!image) throw new ApplicationError("NOT_FOUND", "Image not found.");
  if (image.content.length === 0) throw new ApplicationError("NOT_FOUND", NOT_COPIED_MESSAGE);
  const format = image.mimeType.replace(/^image\//, "").replace(/\+.*$/, "");
  return { ...image, name: `${name}.${format}` };
}

interface NamedFileOperation<Values> {
  /** Such as `documents.upload`. */
  name: string;
  description: string;
  values: z.ZodType<Values>;
}
