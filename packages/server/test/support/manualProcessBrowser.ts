import { sql } from "drizzle-orm";
import { expect, onTestFinished } from "vitest";
import {
  type Browser,
  connectDatabase,
  createLogger,
  type TestEnv,
} from "@getbroccoli/api/testing";
import type { Orm } from "@getbroccoli/sdk/db";

type BoardElement = { children: string[] } & (
  | { type: "Page" }
  | {
      type: "RecordList";
      props: {
        recordType: string;
        columns: string[];
        filter: { field: string; from?: string; to?: string; equals?: unknown; in?: unknown[] }[];
      };
    }
);

export function notFound() {
  return { __typename: "NotFoundError", message: expect.any(String) as unknown };
}

export async function startScreenRun(
  browser: Browser,
  input: { moduleId?: string; processKey?: string; recordId?: string } = {},
) {
  const response = await browser.graphql(
    `mutation($input: ScreenRunStartInput!) {
    processes { startScreenRun(input: $input) {
      screenRun { id process { id layout } page { visit stepKey title specJson stateJson } }
      error { __typename ... on Error { message } }
    } }
  }`,
    { input: { moduleId: "acme.example", processKey: "items", ...input } },
  );
  const body = (await response.json()) as {
    data: {
      processes: {
        startScreenRun: {
          screenRun: {
            id: string;
            page: { specJson: { root: string; elements: Record<string, BoardElement> } };
          } | null;
          error: unknown;
        };
      };
    };
  };
  expect(body).not.toHaveProperty("errors");
  return body.data.processes.startScreenRun;
}

export async function submitScreenRunResult(
  browser: Browser,
  input: { screenRunId: string; visit: number; result: string; stateJson: unknown },
) {
  const response = await browser.graphql(
    `mutation($input: ScreenRunResultInput!) {
      processes { submitScreenRunResult(input: $input) {
        screenRun { id page { visit stepKey title specJson stateJson } }
        endedScreenRunId error { __typename ... on Error { message } }
      } }
    }`,
    { input },
  );
  const body = (await response.json()) as {
    data: {
      processes: {
        submitScreenRunResult: {
          screenRun: unknown;
          endedScreenRunId: string | null;
          error: unknown;
        };
      };
    };
  };
  expect(body).not.toHaveProperty("errors");
  return body.data.processes.submitScreenRunResult;
}

export async function openItems(browser: Browser) {
  const { screenRun, error } = await startScreenRun(browser);
  expect(error).toBeNull();
  expect(screenRun).toMatchObject({ id: expect.any(String) as unknown });
  return screenRun!.id;
}

export async function closeScreenRun(browser: Browser, id: string) {
  const response = await browser.graphql(
    `mutation($input: ScreenRunCloseInput!) {
    processes { closeScreenRun(input: $input) {
      closedScreenRunId error { __typename ... on Error { message } }
    } }
  }`,
    { input: { id } },
  );
  const body = (await response.json()) as { data: { processes: { closeScreenRun: unknown } } };
  expect(body).not.toHaveProperty("errors");
  return body.data.processes.closeScreenRun;
}

export function databaseFor(env: TestEnv) {
  const database = connectDatabase(env.db.url, createLogger("silent"));
  onTestFinished(() => database.close());
  return database.orm;
}

export async function counts(orm: Orm) {
  const result = await orm.execute(sql`
    select (select count(*) from process_runs) as runs,
           (select count(*) from process_run_step_progress) as steps,
           (select count(*) from tasks) as tasks,
           (select count(*) from record_history) as history
  `);
  return result.rows;
}
