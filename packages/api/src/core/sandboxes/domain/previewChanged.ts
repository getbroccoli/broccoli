/** The preview's run or build changed since the owner saw it, so publishing it would send something else. */
export class PreviewChangedError extends Error {
  readonly code = "PREVIEW_CHANGED";

  constructor() {
    super("The preview changed since you tried it. Try the new version before publishing it.");
    this.name = "PreviewChangedError";
  }
}
