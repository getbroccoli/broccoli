import { randomBytes } from "node:crypto";

import type { TestProject } from "vitest/node";

// Global setup runs outside the test runner, so it imports files rather than the index.
import { resolveDatabaseServerUrl } from "./databaseServer";
import type { MigrationJournal } from "../../src/core/db";
import { createTemplateDatabase, dropRunDatabases, type TestRun } from "./testDatabases";

declare module "vitest" {
  export interface ProvidedContext {
    testRun: TestRun;
  }
}

/** The run's template database has core's migrations and those of `journals`. */
export function migratedRun(journals: readonly MigrationJournal[]) {
  return async (project: TestProject) => {
    const run: TestRun = {
      serverUrl: await resolveDatabaseServerUrl(),
      runId: randomBytes(4).toString("hex"),
    };
    try {
      await createTemplateDatabase(run, journals);
    } catch (error) {
      await dropRunDatabases(run);
      throw error;
    }
    project.provide("testRun", run);
    return () => dropRunDatabases(run);
  };
}

export default migratedRun([]);
