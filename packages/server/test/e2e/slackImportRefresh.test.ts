import { connectAndReadSlack, expect, slackTest as test } from "#test/support";

test("refresh returns the updated import and starting the demo is refused while it holds people", async ({
  env,
  slack,
}) => {
  const { browser } = await env.signInAsOwner();
  await browser.graphql(SAVE_COMPANY);
  await connectAndReadSlack(browser);
  slack.pages[0] = [
    { id: "U1", profile: { first_name: "Avery", last_name: "Stone", email: "avery@example.com" } },
  ];

  const refreshed = await browser.graphql(`mutation {
    imports { readSlack { import { id sources { employeeCount } employees { edges { node { email { value } } } } } error { __typename ... on Error { message } } } }
  }`);

  expect(await refreshed.json()).toEqual({
    data: {
      imports: {
        readSlack: {
          import: {
            id: "import",
            sources: [{ employeeCount: 1 }],
            employees: { edges: [{ node: { email: { value: "avery@example.com" } } }] },
          },
          error: null,
        },
      },
    },
  });

  const demo = await browser.graphql("mutation { imports { startDemo { import { id } } } }");

  expect(await demo.json()).toMatchObject({
    data: null,
    errors: [
      {
        message:
          "Remove the people you added or finish reading the files before exploring the demo.",
        extensions: { code: "CONFLICT" },
      },
    ],
  });
  const setup = await browser.graphql("query { setup { step } }");
  expect(await setup.json()).toEqual({ data: { setup: { step: "IMPORT" } } });
  const people = await browser.graphql(
    "query { import { employees { edges { node { email { value } } } } } }",
  );
  expect(await people.json()).toEqual({
    data: {
      import: {
        employees: { edges: [{ node: { email: { value: "avery@example.com" } } }] },
      },
    },
  });
});

test("a malformed Slack response refuses refresh and preserves the imported employees", async ({
  env,
  slack,
}) => {
  slack.pages[0] = [
    { id: "U1", profile: { first_name: "Avery", last_name: "Stone", email: "avery@example.com" } },
  ];
  const { browser } = await env.signInAsOwner();
  await connectAndReadSlack(browser);
  slack.replyToNextUsersList({ ok: true });

  const refreshed = await browser.graphql(READ_SLACK);

  const error = { __typename: "UnavailableError", message: "Could not read Slack." };
  expect(await refreshed.json()).toEqual({
    data: { imports: { readSlack: { import: null, error } } },
  });
  const employees = await browser.graphql(
    "query { import { employees { edges { node { firstName { value } email { value } } } } } }",
  );
  expect(await employees.json()).toEqual({
    data: {
      import: {
        employees: {
          edges: [
            { node: { firstName: { value: "Avery" }, email: { value: "avery@example.com" } } },
          ],
        },
      },
    },
  });
});

const READ_SLACK =
  "mutation { imports { readSlack { import { id } error { __typename ... on Error { message } } } } }";
const SAVE_COMPANY =
  'mutation { company { update(input: { name: "Acme Corp" }) { company { id } error { __typename ... on Error { message } ... on InvalidInputError { fields { field code } } } } } }';
