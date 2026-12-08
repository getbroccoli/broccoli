/* eslint-disable max-lines -- every manual process action's wiring in one end-to-end file. */
import { todayInLondon } from "@broccoli/sdk/dates";
import { sql } from "@broccoli/sdk/db";
import { seedItem } from "@broccoli/module-example/testing";
import {
  type Browser,
  closeScreenRun,
  counts,
  databaseFor,
  expect,
  expectBlockedBy,
  exampleTest,
  openItems,
  signInEmployee,
  submitScreenRunResult,
} from "#test/support";

exampleTest(
  "Ana reassigns an item and the run names every visit back to the board",
  async ({ env }) => {
    const owner = await env.signInAsOwner();
    const ana = await signInEmployee(env, "Ana", ["acme.example.COORDINATOR"]);
    const sam = await signInEmployee(env, "Samuel");
    const itemId = await seedItem(databaseFor(env), {
      reference: "I-1",
      date: todayInLondon(),
      assigneeId: ana.id,
    });

    const id = await openReassignment(ana.browser, itemId);
    expect(
      await submitScreenRunResult(ana.browser, {
        screenRunId: id,
        visit: 3,
        result: "save",
        stateJson: { form: { assignee: sam.id } },
      }),
    ).toMatchObject({
      screenRun: { id, page: { visit: 5, stepKey: "board" } },
      error: null,
    });
    expect(await readItem(ana.browser, itemId)).toEqual({
      data: {
        recordsByIds: [{ access: { canUpdate: true }, valuesJson: { assignee: sam.id } }],
        recordHistory: {
          edges: [
            {
              node: {
                operation: "UPDATED",
                author: { kind: "SIGNED_IN_USER", email: "ana@example.com" },
                cause: { kind: "PROCESS_RUN_STEP", ref: `${id}/4` },
                changes: [{ field: "assignee", oldValue: ana.id, newValue: sam.id }],
              },
            },
          ],
        },
      },
    });
    const stored = {
      data: {
        manualProcessRun: {
          id,
          process: { id: "acme.example/items" },
          status: "IN_PROGRESS",
          visits: [
            { visit: 1, stepKey: "board", result: "open", valuesJson: { itemId } },
            { visit: 2, stepKey: "item", result: "reassign", valuesJson: {} },
            { visit: 3, stepKey: "reassign", result: "save", valuesJson: { assignee: sam.id } },
            { visit: 4, stepKey: "save", result: null, valuesJson: {} },
            { visit: 5, stepKey: "board", result: null, valuesJson: {} },
          ],
        },
      },
    };
    expect(await (await ana.browser.graphql(readRun, { id })).json()).toEqual(stored);
    expect(await (await owner.browser.graphql(readRun, { id })).json()).toEqual(stored);
    expect(await (await sam.browser.graphql(readRun, { id })).json()).toEqual({
      data: { manualProcessRun: null },
    });
  },
);

exampleTest(
  "Ana can clear an assignee only after the reassignment form has loaded",
  async ({ env }) => {
    await env.seed.owner();
    const ana = await signInEmployee(env, "Ana", ["acme.example.COORDINATOR"]);
    const orm = databaseFor(env);
    const itemId = await seedItem(orm, {
      reference: "I-1",
      date: todayInLondon(),
      assigneeId: ana.id,
    });
    const screenRunId = await openReassignment(ana.browser, itemId);
    const save = { screenRunId, visit: 3, result: "save" };
    const before = await counts(orm);

    const response = await ana.browser.graphql(
      `mutation($input: ScreenRunResultInput!) {
      processes { submitScreenRunResult(input: $input) {
        screenRun { id }
        error { __typename ... on InvalidInputError { message fields { field code } } }
      } }
    }`,
      { input: { ...save, stateJson: {} } },
    );
    expect(await response.json()).toEqual({
      data: {
        processes: {
          submitScreenRunResult: {
            screenRun: null,
            error: {
              __typename: "InvalidInputError",
              message: "The form has not loaded: try again once it shows.",
              fields: [{ field: "stateJson", code: "missing_value" }],
            },
          },
        },
      },
    });
    expect(await counts(orm)).toEqual(before);
    expect(await readItem(ana.browser, itemId)).toEqual({
      data: {
        recordsByIds: [{ access: { canUpdate: true }, valuesJson: { assignee: ana.id } }],
        recordHistory: { edges: [] },
      },
    });

    expect(
      await submitScreenRunResult(ana.browser, {
        ...save,
        stateJson: { form: { assignee: null } },
      }),
    ).toMatchObject({
      screenRun: { id: screenRunId, page: { visit: 5, stepKey: "board" } },
      error: null,
    });
    expect(await readItem(ana.browser, itemId)).toMatchObject({
      data: {
        recordsByIds: [{ valuesJson: { assignee: null } }],
        recordHistory: {
          edges: [{ node: { changes: [{ field: "assignee", oldValue: ana.id, newValue: null }] } }],
        },
      },
    });
  },
);

exampleTest("browsing the reassignment form and backing out stores nothing", async ({ env }) => {
  await env.seed.owner();
  const ana = await signInEmployee(env, "Ana", ["acme.example.COORDINATOR"]);
  const orm = databaseFor(env);
  const itemId = await seedItem(orm, { reference: "Browse", date: todayInLondon() });
  const before = await counts(orm);
  const id = await openReassignment(ana.browser, itemId);
  expect(
    await submitScreenRunResult(ana.browser, {
      screenRunId: id,
      visit: 3,
      result: "back",
      stateJson: { form: { assignee: ana.id } },
    }),
  ).toMatchObject({ screenRun: { page: { visit: 4, stepKey: "item" } }, error: null });
  expect(await closeScreenRun(ana.browser, id)).toMatchObject({
    closedScreenRunId: id,
    error: null,
  });
  expect(await counts(orm)).toEqual(before);
});

exampleTest(
  "refuses Samuel's save on his own item before waiting for employment writes",
  async ({ env }) => {
    await env.seed.owner();
    const sam = await signInEmployee(env, "Samuel");
    const orm = databaseFor(env);
    const itemId = await seedItem(orm, {
      reference: "Own",
      date: todayInLondon(),
      assigneeId: sam.id,
    });
    const before = await counts(orm);
    const id = await openReassignment(sam.browser, itemId);
    const save = () =>
      sam.browser.graphql(
        `mutation($input: ScreenRunResultInput!) {
    processes { submitScreenRunResult(input: $input) { screenRun { id } error { __typename } } }
  }`,
        {
          input: {
            screenRunId: id,
            visit: 3,
            result: "save",
            stateJson: { form: { assignee: null } },
          },
        },
      );
    let response: Promise<Response>;
    const refusedWhileLocked = await orm.transaction(async (tx) => {
      await tx.execute(sql`lock table employments in share row exclusive mode`);
      const { rows } = await tx.execute<{ pid: number }>(sql`select pg_backend_pid() as pid`);
      response = save();
      return Promise.race([
        response.then(() => true),
        expectBlockedBy(orm, rows[0]!.pid).then(() => false),
      ]);
    });
    expect(await (await response!).json()).toMatchObject({
      errors: [{ message: "You are not allowed to do this.", extensions: { code: "FORBIDDEN" } }],
    });
    expect(refusedWhileLocked).toBe(true);
    expect(await counts(orm)).toEqual(before);
    expect(await readItem(sam.browser, itemId)).toEqual({
      data: {
        recordsByIds: [{ access: { canUpdate: false }, valuesJson: { assignee: sam.id } }],
        recordHistory: { edges: [] },
      },
    });
  },
);

exampleTest(
  "Ana edits an item's notes and the record port reads back what the editor wrote",
  async ({ env }) => {
    await env.seed.owner();
    const ana = await signInEmployee(env, "Ana", ["acme.example.COORDINATOR"]);
    const itemId = await seedItem(databaseFor(env), {
      reference: "I-1",
      date: todayInLondon(),
      notes: AGENT_NOTES,
    });
    const id = await openNotes(ana.browser, itemId);

    expect(
      await submitScreenRunResult(ana.browser, {
        screenRunId: id,
        visit: 3,
        result: "save",
        stateJson: { notes: { notes: EDITED_NOTES } },
      }),
    ).toMatchObject({ screenRun: { id }, error: null });
    expect(await notesOf(ana.browser)).toBe(EDITED_NOTES);
  },
);

exampleTest(
  "refuses a notes save before the form has loaded and keeps the notes",
  async ({ env }) => {
    await env.seed.owner();
    const ana = await signInEmployee(env, "Ana", ["acme.example.COORDINATOR"]);
    const itemId = await seedItem(databaseFor(env), {
      reference: "I-1",
      date: todayInLondon(),
      notes: AGENT_NOTES,
    });
    const id = await openNotes(ana.browser, itemId);

    const response = await ana.browser.graphql(
      `mutation($input: ScreenRunResultInput!) {
      processes { submitScreenRunResult(input: $input) {
        error { __typename ... on InvalidInputError { fields { field code } } }
      } }
    }`,
      { input: { screenRunId: id, visit: 3, result: "save", stateJson: {} } },
    );

    expect(await response.json()).toEqual({
      data: {
        processes: {
          submitScreenRunResult: {
            error: {
              __typename: "InvalidInputError",
              fields: [{ field: "stateJson", code: "missing_value" }],
            },
          },
        },
      },
    });
    expect(await notesOf(ana.browser)).toBe(AGENT_NOTES);
  },
);

exampleTest("allows a screen result client to request UnavailableError", async ({ env }) => {
  const { browser } = await env.signInAsOwner();
  const id = await openItems(browser);
  const response = await browser.graphql(
    `mutation($input: ScreenRunResultInput!) {
      processes { submitScreenRunResult(input: $input) {
        error { __typename ... on UnavailableError { message } }
      } }
    }`,
    { input: { screenRunId: id, visit: 1, result: "not-offered", stateJson: {} } },
  );
  expect(await response.json()).toEqual({
    data: { processes: { submitScreenRunResult: { error: { __typename: "InvalidInputError" } } } },
  });
});

async function readItem(browser: Browser, itemId: string): Promise<unknown> {
  const response = await browser.graphql(
    `query($item: ID!) {
    recordsByIds(recordType: "acme.example.Item", ids: [$item], fields: ["assignee"]) { access { canUpdate } valuesJson }
    recordHistory(recordType: "acme.example.Item", recordId: $item, first: 1) {
      edges { node { operation author { kind email } cause { kind ref } changes { field oldValue newValue } } }
    }
  }`,
    { item: itemId },
  );
  return response.json();
}

async function openReassignment(browser: Browser, itemId: string) {
  const id = await openItems(browser);
  expect(
    await submitScreenRunResult(browser, {
      screenRunId: id,
      visit: 1,
      result: "open",
      stateJson: { selected: { itemId } },
    }),
  ).toMatchObject({ screenRun: { page: { visit: 2, stepKey: "item" } }, error: null });
  expect(
    await submitScreenRunResult(browser, {
      screenRunId: id,
      visit: 2,
      result: "reassign",
      stateJson: {},
    }),
  ).toMatchObject({ screenRun: { page: { visit: 3, stepKey: "reassign" } }, error: null });
  return id;
}

const readRun = `query($id: ID!) {
  manualProcessRun(id: $id) { id process { id } status visits { visit stepKey result valuesJson } }
}`;

async function notesOf(browser: Browser): Promise<unknown> {
  const response = await browser.graphql(
    '{ records(recordType: "acme.example.Item", fields: ["notes"]) { edges { node { valuesJson } } } }',
  );
  const { data } = (await response.json()) as {
    data: { records: { edges: { node: { valuesJson: { notes: unknown } } }[] } };
  };
  return data.records.edges[0]!.node.valuesJson.notes;
}

async function openNotes(browser: Browser, itemId: string) {
  const id = await openItems(browser);
  await submitScreenRunResult(browser, {
    screenRunId: id,
    visit: 1,
    result: "open",
    stateJson: { selected: { itemId } },
  });
  expect(
    await submitScreenRunResult(browser, {
      screenRunId: id,
      visit: 2,
      result: "editNotes",
      stateJson: {},
    }),
  ).toMatchObject({ screenRun: { page: { visit: 3, stepKey: "notes" } }, error: null });
  return id;
}

// The editor's normal form of packages/web-sdk/src/markdown/markdownEditor.fixture.md.
const AGENT_NOTES = [
  "## Goal",
  "",
  "Ship **bold**, *italic*, `code` and [a link](https://example.com) this week.",
  "",
  "### Steps",
  "",
  "1. Draft the plan",
  "   - Ask the team",
  "   - Write it down",
  "2. Review it",
  "",
  "- [x] Pick the editor",
  "- [ ] Ship the notes",
  "",
  "| Left | Centre | Right |",
  "| :--- | :----: | ----: |",
  "| a    |    b   |     c |",
  "",
  "```ts",
  "const answer = 42;",
  "```",
  "",
  "![Screenshot](attachment:00000000-0000-4000-8000-000000000001)",
  "",
  "~~strike~~ and <https://auto.link>",
  "",
  "Line one<br>line two",
  "",
].join("\n");
// What the editor writes after a person changes cell a to z and ticks the open task.
const EDITED_NOTES = AGENT_NOTES.replace("| a    |", "| z    |").replace(
  "- [ ] Ship the notes",
  "- [x] Ship the notes",
);
