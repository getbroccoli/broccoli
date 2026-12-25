import { MemoryStore } from "express-rate-limit";
import { ApplicationError, invalidInput } from "@getbroccoli/sdk";

import {
  type DownloadedFile,
  downloadCommand,
  type FileDownloadOperation,
  type FileOperation,
  type FileUploadOperation,
  uploadCommand,
} from "../../../../core/files";
import type { AgentFileLink, AgentFileLinkService } from "../../app";
import type { AgentCaller } from "../mcpAgentTools";
import { answered, MAX_ANSWER_BYTES, type OperationOutcome } from "./answer";
import { refused } from "./document";

/** What a tool call says about its file: its name alone asks for a link. */
export interface CalledFile {
  name: string;
  text?: string;
}

export type PrepareFile = (
  operation: FileOperation,
  values: Record<string, unknown>,
  file: CalledFile | undefined,
) => Promise<() => Promise<OperationOutcome>>;

/** Where a one-time link sends or gets its file, under the instance's origin. */
export const AGENT_FILES_PATH = "/api/agent-files";

/** Refused before it ran, over a limit of one minute. */
export class TooManyFiles extends ApplicationError {
  constructor() {
    super("UNAVAILABLE", "Too many files. Try again in a minute.");
  }
}

/** Counts one run of a limited operation for the person; throws `TooManyFiles` over the limit. */
export type CountFileRun = (operation: FileUploadOperation, userId: string) => Promise<void>;

/** One count for the runs by link and by call; a module's operations share it, as its routes do. */
export function createFileRunLimit(): CountFileRun {
  const store = new MemoryStore();
  store.init({ windowMs: 60_000 } as Parameters<MemoryStore["init"]>[0]);
  return async ({ name, runsPerMinute }, userId) => {
    if (runsPerMinute === undefined) return;
    const { totalHits } = await store.increment(`${userId} ${name.split(".")[0]}`);
    if (totalHits > runsPerMinute) throw new TooManyFiles();
  };
}

/** The values as the operation reads them; refused with the wrong fields and their codes. */
export function parsedValues({ values: schema }: FileOperation, values: unknown): unknown {
  const parsed = schema.safeParse(values);
  if (parsed.success) return parsed.data;
  throw invalidInput(
    parsed.error.issues.map(({ path, code, ...issue }) => ({
      field: [...path, ...("keys" in issue ? issue.keys : [])].join(".") || "values",
      code,
    })),
  );
}

/** Checks a tool call's file operation, and returns what runs it or hands out its link. */
export function fileOperationsOf(
  caller: AgentCaller,
  links: AgentFileLinkService,
  countRun: CountFileRun,
): PrepareFile {
  const { ctx } = caller;
  const prepareUpload = async (
    operation: FileUploadOperation,
    values: Record<string, unknown>,
    file: CalledFile | undefined,
  ): ReturnType<PrepareFile> => {
    const { name, kind } = operation;
    if (!file) throw refused(`${name} takes a file. Give file.name, or file.name and file.text.`);
    const parsed = parsedValues(operation, values);
    const { text } = file;
    const fileName = baseNameOf(file.name);
    if (text === undefined) {
      await operation.authorize?.(ctx, parsed, fileName);
      const link = await issueLink(links, caller, { operation: name, values, fileName });
      return () => Promise.resolve(uploadLinkOutcome(link, file.name));
    }
    await countRun(operation, ctx.user!.userId);
    await operation.authorize?.(ctx, parsed, fileName);
    const upload = { name: fileName, bytes: Buffer.from(text, "utf8") };
    return async () => answered(name, kind, { result: await operation.run(ctx, parsed, upload) });
  };

  const prepareDownload = async (
    operation: FileDownloadOperation,
    values: Record<string, unknown>,
  ): ReturnType<PrepareFile> => {
    const parsed = parsedValues(operation, values);
    const link = await issueLink(links, caller, { operation: operation.name, values });
    return async () => downloadOutcome(await operation.run(ctx, parsed), link);
  };

  return (operation, values, file) => {
    if (operation.source === "file_upload") return prepareUpload(operation, values, file);
    if (file) throw refused(`${operation.name} takes no file.`);
    return prepareDownload(operation, values);
  };
}

/** A signed link with the address it opens. */
interface IssuedLink {
  ticket: string;
  url: string;
  expiresAt: Date;
}

async function issueLink(
  links: AgentFileLinkService,
  { ctx, clientId, origin }: AgentCaller,
  run: Pick<AgentFileLink, "operation" | "values" | "fileName">,
): Promise<IssuedLink> {
  const { user, agentConnection } = ctx;
  const connection = { userId: user!.userId, clientId, connectionId: agentConnection!.id };
  const link = await links.issueLink({ ...connection, ...run });
  if (!link) throw refused("These values are too long for a link.");
  return { ...link, url: `${origin}${AGENT_FILES_PATH}` };
}

/** The name without the folders an agent may give with it, on any system. */
function baseNameOf(path: string): string {
  return path.slice(Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\")) + 1);
}

function uploadLinkOutcome(link: IssuedLink, path: string): OperationOutcome {
  return {
    outcome: "answered_by_broccoli",
    isLinkOnly: true,
    content: {
      link: {
        command: uploadCommand({ ...link, path }),
        expiresAt: link.expiresAt.toISOString(),
      },
      note: "Nothing has run yet. Run the command from the folder that holds the file. It works once.",
    },
  };
}

/** What a chat app shows as a picture; larger ones may pass its limit on an answer. */
const SHOWN_IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/webp", "image/gif"]);
const MAX_SHOWN_IMAGE_BYTES = 700 * 1024;

/** The file's facts and link, with a small image or a short text itself. */
function downloadOutcome(
  { name, mimeType, content: bytes }: DownloadedFile,
  issued: IssuedLink,
): OperationOutcome {
  const link = {
    command: downloadCommand({ ...issued, fileName: name }),
    expiresAt: issued.expiresAt.toISOString(),
  };
  const result = { name, mimeType, sizeBytes: bytes.length };
  const content = { result, link };
  if (SHOWN_IMAGE_TYPES.has(mimeType)) {
    const isShown = bytes.length <= MAX_SHOWN_IMAGE_BYTES;
    return {
      outcome: "answered_by_broccoli",
      content,
      ...(isShown && { image: { mimeType, data: bytes.toString("base64") } }),
    };
  }
  const text = textOf(bytes);
  const withText = { result: { ...result, text }, link };
  const isShort = text !== null && Buffer.byteLength(JSON.stringify(withText)) <= MAX_ANSWER_BYTES;
  return { outcome: "answered_by_broccoli", content: isShort ? withText : content };
}

/** The file as text; null for one too large to answer with, or that is not UTF-8 text. */
function textOf(bytes: Buffer): string | null {
  if (bytes.length > MAX_ANSWER_BYTES || bytes.includes(0)) return null;
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}
