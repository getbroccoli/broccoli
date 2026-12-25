import { z } from "zod";

import {
  type FileDownloadOperation,
  type FileOperation,
  type FileUploadOperation,
  fileDownload,
  fileUpload,
  type OperationFile,
} from "../../src/core/files";
import { ticketOf } from "./agentFiles";
import type { connectedFileAgent } from "./agentFiles";

/** An agent on the real file link route. */
type FileAgent = Awaited<ReturnType<typeof connectedFileAgent>>;

export interface UploadOperationOptions {
  name?: string;
  maxBytes?: number;
  runsPerMinute?: number;
  authorize?: FileUploadOperation["authorize"];
  run?: FileUploadOperation["run"];
}

/** A small upload operation that keeps each file it receives in `stored`. */
export function uploadFileOperation(
  stored: OperationFile[],
  { name = "files.upload", run, ...options }: UploadOperationOptions = {},
): FileOperation {
  return fileUpload({
    name,
    kind: "write",
    description: "Stores a file.",
    values: z.strictObject({ note: z.string().optional() }),
    returns: "name sizeBytes",
    maxBytes: 1024,
    run:
      run ??
      ((_ctx, _values, file) => {
        stored.push(file);
        return Promise.resolve({ name: file.name, sizeBytes: file.bytes.length });
      }),
    ...options,
  });
}

/** A small download operation that runs `run` for each call. */
export function downloadFileOperation(run: FileDownloadOperation["run"]): FileOperation {
  return fileDownload({
    name: "files.download",
    description: "Gives a file.",
    values: z.strictObject({}),
    run,
  });
}

/** The link ticket from a tool call's answer. */
export async function askFileLink(
  agent: FileAgent,
  tool: "run_read" | "run_write",
  input: Record<string, unknown>,
) {
  const result = await agent.call(tool, input);
  return { result, ticket: ticketOf(result) };
}
