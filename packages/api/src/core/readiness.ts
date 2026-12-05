export type ReadinessStatus = "starting" | "ready" | "unavailable";

type StartupState = "finishing" | "started" | "failed";

/** Answers readiness probes: ready only after the start finished and while the database responds. */
export class Readiness {
  readonly #checkDatabase: () => Promise<void>;
  #startup: StartupState = "finishing";

  constructor(checkDatabase: () => Promise<void>) {
    this.#checkDatabase = checkDatabase;
  }

  /** The start finished: custom fields loaded and jobs started. */
  markStarted(): void {
    this.#startup = "started";
  }

  /** Whether the start finished. */
  get started(): boolean {
    return this.#startup === "started";
  }

  markFailed(): void {
    this.#startup = "failed";
  }

  async check(): Promise<ReadinessStatus> {
    if (this.#startup === "finishing") {
      return "starting";
    }
    if (this.#startup === "failed") {
      return "unavailable";
    }
    return (await this.#isDatabaseReachable()) ? "ready" : "unavailable";
  }

  async #isDatabaseReachable(): Promise<boolean> {
    try {
      await this.#checkDatabase();
      return true;
    } catch {
      return false;
    }
  }
}
