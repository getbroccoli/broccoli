import { documentRefusalOf } from "../documentRefusal";
import type { DocumentUploadRefusal } from "../uploadDocument";

/** A file in the dialog's list, and how far its upload is. */
export interface ChosenFile {
  file: File;
  status: "waiting" | "adding" | "added";
  /** Why the browser or the route refused it. */
  refusal?: DocumentUploadRefusal;
}

/** The refusals that name no field and that every other file of the batch would get too. */
const BATCH_REFUSALS = new Set(["forbidden", "not_found", "unauthenticated"]);

/** A file as the user chose it, refused at once when the route could not take it. */
export function chosenFile(file: File): ChosenFile {
  const code = documentRefusalOf(file);
  return { file, status: "waiting", ...(code && { refusal: { code, field: "file" } }) };
}

/**
 * Uploads the files one at a time in order, passing over those the browser refused. A refused file
 * does not stop the rest, except at the upload limit; a refused place, or an aborted signal once the current file finished, does.
 */
export async function addFiles({
  files,
  upload,
  signal,
  onProgress,
}: {
  files: readonly ChosenFile[];
  upload: (file: File) => Promise<DocumentUploadRefusal | null>;
  signal: AbortSignal;
  onProgress: (files: ChosenFile[]) => void;
}): Promise<{
  /** The files that were not added, refused or not sent. */
  left: ChosenFile[];
  placeRefusal?: DocumentUploadRefusal;
}> {
  const steps = files.map(({ file }) => chosenFile(file));
  const report = (index: number, step: Omit<ChosenFile, "file">) => {
    steps[index] = { file: files[index]!.file, ...step };
    onProgress([...steps]);
  };
  for (const [index, { file }] of files.entries()) {
    if (signal.aborted) break;
    if (steps[index]!.refusal) continue;
    report(index, { status: "adding" });
    const refusal = await upload(file).catch(() => ({ code: "upload_failed" }));
    if (refusal && refusesPlace(refusal)) {
      report(index, { status: "waiting" });
      return { left: notAdded(steps), placeRefusal: refusal };
    }
    report(index, refusal ? { status: "waiting", refusal } : { status: "added" });
    if (refusal?.code === "rate_limited") break;
  }
  return { left: notAdded(steps) };
}

function notAdded(files: readonly ChosenFile[]): ChosenFile[] {
  return files.filter(({ status }) => status !== "added");
}

function refusesPlace({ code, field }: DocumentUploadRefusal): boolean {
  return field === "category" || field === "folderId" || BATCH_REFUSALS.has(code);
}
