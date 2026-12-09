import { todayInLondon } from "@getbroccoli/sdk/dates";
import { seedItem } from "@getbroccoli/module-example/testing";
import {
  type Browser,
  databaseFor,
  expect,
  exampleTest,
  openItems,
  signInEmployee,
  submitScreenRunResult,
} from "#test/support";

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
