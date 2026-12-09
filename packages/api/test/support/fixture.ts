import { inject, test as baseTest } from "vitest";
import type { Orm, Transact } from "@getbroccoli/sdk/db";

import { connectDatabase } from "../../src/core/db";
import { createLogger } from "../../src/core/logger";
import { type FakeDecisions, startFakeDecisions } from "./fakeDecisions";
import { createTestDatabase } from "./testDatabases";
import { TestEnv } from "./testEnv";
import { startFakeSlack } from "./fakeSlack";
import { TestSeed } from "./testSeed";
import { testTransactor } from "./testTransactor";

/**
 * Vitest's `test` with fixtures, each created only for the tests that use it:
 * `env`, a running Broccoli for end-to-end tests (seed it with `env.seed`), and
 * `orm` and `seed`, a fresh migrated database for use-case integration tests (its
 * URL is `databaseUrl`), `transact`, transactions on `orm` whose events nobody
 * receives, and `fakeDecisions`, a local model with scripted answers.
 */
export const test = baseTest.extend<{
  env: TestEnv;
  orm: Orm;
  databaseUrl: string;
  seed: TestSeed;
  transact: Transact;
  fakeDecisions: FakeDecisions;
}>({
  // eslint-disable-next-line no-empty-pattern -- Vitest reads fixture dependencies from this pattern.
  env: async ({}, use) => {
    const env = await TestEnv.start();
    await use(env);
    await env.stop();
  },
  // eslint-disable-next-line no-empty-pattern -- Vitest reads fixture dependencies from this pattern.
  databaseUrl: async ({}, use) => {
    const testDatabase = await createTestDatabase(inject("testRun"));
    try {
      await use(testDatabase.url);
    } finally {
      await testDatabase.drop();
    }
  },
  orm: async ({ databaseUrl }, use) => {
    const database = connectDatabase(databaseUrl, createLogger("silent"));
    try {
      await use(database.orm);
    } finally {
      await database.close();
    }
  },
  seed: async ({ orm }, use) => {
    await use(new TestSeed(orm));
  },
  transact: async ({ orm }, use) => {
    await use(testTransactor(orm));
  },
  // eslint-disable-next-line no-empty-pattern -- Vitest reads fixture dependencies from this pattern.
  fakeDecisions: async ({}, use) => {
    const fake = await startFakeDecisions();
    try {
      await use(fake);
    } finally {
      await fake.stop();
    }
  },
});

/** The API with a local Slack relay and workspace. */
export const slackTest = test.extend<{
  slack: Awaited<ReturnType<typeof startFakeSlack>>;
  env: TestEnv;
}>({
  // eslint-disable-next-line no-empty-pattern -- Vitest reads fixture dependencies from this pattern.
  slack: async ({}, use) => {
    const slack = await startFakeSlack();
    try {
      await use(slack);
    } finally {
      await slack.stop();
    }
  },
  env: async ({ slack }, use) => {
    const env = await TestEnv.start({ slack: { relayUrl: slack.url, apiUrl: slack.url } });
    try {
      await use(env);
    } finally {
      await env.stop();
    }
  },
});
