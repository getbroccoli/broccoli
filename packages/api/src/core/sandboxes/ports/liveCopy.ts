/** The steps of a live copy, as a failure names them; never a row, a SQL error or a tool's output. */
export const LIVE_COPY_STEPS = ["DUMP", "RESTORE", "FILES", "POST_DATA", "SCRUB", "CHECK"] as const;
export type LiveCopyStep = (typeof LIVE_COPY_STEPS)[number];

/** A live copy that failed at `step`; carries nothing but the step and the tool's exit code. */
export class LiveCopyFailure extends Error {
  constructor(
    readonly step: LiveCopyStep,
    readonly exitCode: number | null = null,
  ) {
    super("Live copy failed");
  }
}

/**
 * Copies live's database into the preview's empty database, without secrets, scheduled jobs or the
 * bytes of files other than images. Throws `LiveCopyFailure`. `bytes` is the size of the copy;
 * `imagesSkipped` counts images left without bytes past the copier's cap.
 */
export type LiveCopier = (input: { targetUrl: string; signal: AbortSignal }) => Promise<{
  bytes: number;
  imagesSkipped: number;
}>;
