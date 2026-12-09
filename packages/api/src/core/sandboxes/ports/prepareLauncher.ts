import type { PrepareSeed } from "./prepareSeed";

/** Runs prepare, the release code that fills a new sandbox database, as its own process. */
export interface PrepareLauncher {
  /** Runs prepare against `databaseUrl` to its end. */
  run(input: {
    databaseUrl: string;
    ownerUserId: string;
    seed?: PrepareSeed;
  }): Promise<PrepareExit>;
}

/** How prepare ended: an exit code, or the signal that killed it. */
export interface PrepareExit {
  code: number | null;
  signal: string | null;
}
