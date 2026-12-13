import {
  type Browser,
  exampleItems,
  exampleTest,
  expect,
  ITEM_TYPE,
  signInEmployee,
  test,
} from "#test/support";

test("lets an admin create and update a label and refuses an employee's update", async ({
  env,
}) => {
  await env.seed.owner();
  const admin = await signInEmployee(env, "Ada", ["ADMIN"]);
  const employee = await signInEmployee(env, "Sam");
  const label = await createBugLabel(admin.browser);

  const updated = await admin.browser.graphql(UPDATE_LABEL, {
    input: { id: label.id, name: "Regression", colour: "PURPLE", description: "Used to work" },
  });
  const refused = await employee.browser.graphql(UPDATE_LABEL, {
    input: { id: label.id, name: "Different name" },
  });

  expect(await updated.json()).toEqual({
    data: {
      updateLabel: {
        label: { ...label, name: "Regression", colour: "PURPLE", description: "Used to work" },
        error: null,
      },
    },
  });
  expect(await refused.json()).toMatchObject({
    errors: [{ message: "Only admins can do this.", extensions: { code: "FORBIDDEN" } }],
  });
});

exampleTest("sets and reads an example item's labels over GraphQL", async ({ env }) => {
  const { admin, own } = await exampleItems(env);
  const label = await createBugLabel(admin.browser);
  const record = { recordType: ITEM_TYPE, recordId: own };

  const changed = await admin.browser.graphql(
    `mutation($input: SetRecordLabelsInput!) {
      setRecordLabels(input: $input) {
        recordLabels { canChange labels { ${LABEL_FIELDS} } }
        error { __typename }
      }
    }`,
    { input: { ...record, labelIds: [label.id] } },
  );
  const read = await admin.browser.graphql(
    `query($recordType: String!, $recordId: ID!) {
      recordLabels(recordType: $recordType, recordId: $recordId) {
        canChange labels { ${LABEL_FIELDS} }
      }
    }`,
    record,
  );

  const recordLabels = { canChange: true, labels: [label] };
  expect(await changed.json()).toEqual({
    data: { setRecordLabels: { recordLabels, error: null } },
  });
  expect(await read.json()).toEqual({ data: { recordLabels } });
});

const LABEL_FIELDS = "id name colour description archived";

const UPDATE_LABEL = `mutation($input: UpdateLabelInput!) {
  updateLabel(input: $input) { label { ${LABEL_FIELDS} } error { __typename } }
}`;

async function createBugLabel(browser: Browser) {
  const response = await browser.graphql(
    `mutation($input: CreateLabelInput!) {
      createLabel(input: $input) { label { ${LABEL_FIELDS} } error { __typename } }
    }`,
    { input: { name: "Bug", colour: "RED" } },
  );
  const body = (await response.json()) as {
    data: { createLabel: { label: { id: string } } };
  };
  expect(body).toMatchObject({
    data: {
      createLabel: {
        label: {
          name: "Bug",
          colour: "RED",
          description: null,
          archived: false,
        },
        error: null,
      },
    },
  });
  expect(body.data.createLabel.label.id).toBeTypeOf("string");
  return body.data.createLabel.label;
}
