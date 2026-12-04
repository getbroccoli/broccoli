import { exampleFieldsModule, expect, optionalModules, signInEmployee, test } from "#test/support";

test("the assignee and asker can change deal value until the task is done", async ({ env }) => {
  await env.restart({ modules: [...optionalModules({ timeOff: true }), exampleFieldsModule()] });
  await env.seed.owner();
  const assignee = await signInEmployee(env, "Morgan");
  const asker = await signInEmployee(env, "Charlie");
  const { id } = await env.seed.task({
    assigneeEmployeeId: assignee.id,
    askedByEmployeeId: asker.id,
  });

  const saved = await assignee.browser.graphql(updateTaskFields, {
    input: {
      id,
      fields: [{ fieldId: "example.dealValue", valueJson: 12000 }],
      changeReason: "Signed",
    },
  });
  const changes = [{ field: "fields.example.dealValue", oldValue: null, newValue: "12000" }];
  const line = { reason: "Signed", changes };
  expect(await saved.json()).toEqual({
    data: {
      tasks: {
        updateFields: {
          task: { id, fields: [{ field: { id: "example.dealValue" }, valueJson: 12000 }] },
          historyLine: line,
          error: null,
        },
      },
    },
  });

  for (const { browser } of [assignee, asker]) {
    const reloaded = await browser.graphql(readTaskFields, { id });
    expect(await reloaded.json()).toEqual({
      data: {
        task: {
          fields: [
            {
              field: { id: "example.dealValue", label: "Deal value", type: "NUMBER" },
              customFieldType: "NUMBER",
              valueJson: 12000,
            },
          ],
          access: { canUpdate: true, editableFields: ["example.dealValue"] },
          history: { edges: [{ node: line }] },
        },
      },
    });
    const history = await browser.graphql(taskRecordHistory, { id });
    expect(await history.json()).toEqual({ data: { recordHistory: { edges: [{ node: line }] } } });
  }

  const revised = await asker.browser.graphql(updateTaskFields, {
    input: { id, fields: [{ fieldId: "example.dealValue", valueJson: 15000 }] },
  });
  expect(await revised.json()).toMatchObject({
    data: {
      tasks: {
        updateFields: {
          task: { id, fields: [{ field: { id: "example.dealValue" }, valueJson: 15000 }] },
          error: null,
        },
      },
    },
  });
  const completed = await assignee.browser.graphql(
    `mutation Done($id: ID!) {
    tasks { markDone(input: { id: $id }) { task { status } error { __typename } } }
  }`,
    { id },
  );
  expect(await completed.json()).toEqual({
    data: { tasks: { markDone: { task: { status: "DONE" }, error: null } } },
  });

  const refused = await assignee.browser.graphql(updateTaskFields, {
    input: { id, fields: [{ fieldId: "example.dealValue", valueJson: 0 }] },
  });
  expect(await refused.json()).toEqual({
    data: {
      tasks: {
        updateFields: {
          task: null,
          historyLine: null,
          error: { __typename: "ConflictError" },
        },
      },
    },
  });
  const done = await asker.browser.graphql(readTaskFields, { id });
  expect(await done.json()).toMatchObject({
    data: {
      task: {
        fields: [{ valueJson: 15000 }],
        access: { canUpdate: false, editableFields: [] },
      },
    },
  });
});

test("hides task values and history and refuses edits for the subject, an admin and the owner", async ({
  env,
}) => {
  await env.restart({ modules: [...optionalModules({ timeOff: true }), exampleFieldsModule()] });
  const owner = await env.signInAsOwner();
  const assignee = await signInEmployee(env, "Morgan");
  const subject = await signInEmployee(env, "Alex");
  const admin = await signInEmployee(env, "Avery", ["ADMIN"]);
  const { id } = await env.seed.task({
    assigneeEmployeeId: assignee.id,
    subjectEmployeeId: subject.id,
  });
  const input = {
    id,
    fields: [{ fieldId: "example.dealValue", valueJson: 12000 }],
    changeReason: "Signed",
  };
  const saved = await assignee.browser.graphql(updateTaskFields, { input });
  expect(await saved.json()).toMatchObject({
    data: {
      tasks: { updateFields: { task: { id }, historyLine: { reason: "Signed" }, error: null } },
    },
  });

  for (const { browser } of [subject, admin, owner]) {
    const task = await browser.graphql(readTaskFields, { id });
    expect(await task.json()).toEqual({ data: { task: null } });
    const history = await browser.graphql(taskRecordHistory, { id });
    expect(await history.json()).toMatchObject({
      data: null,
      errors: [{ message: "You cannot read this history.", extensions: { code: "FORBIDDEN" } }],
    });
    const edit = await browser.graphql(updateTaskFields, {
      input: { id, fields: [{ fieldId: "example.dealValue", valueJson: 1 }] },
    });
    expect(await edit.json()).toEqual({
      data: {
        tasks: {
          updateFields: { task: null, historyLine: null, error: { __typename: "NotFoundError" } },
        },
      },
    });
  }
});

test("returns an empty Task.fields list without the declaring module", async ({ env }) => {
  await env.seed.owner();
  const assignee = await signInEmployee(env, "Morgan");
  const { id } = await env.seed.task({ assigneeEmployeeId: assignee.id });

  const response = await assignee.browser.graphql(
    `query Fields($id: ID!) {
    task(id: $id) { fields { field { id } } access { canUpdate editableFields } }
  }`,
    { id },
  );

  expect(await response.json()).toEqual({
    data: { task: { fields: [], access: { canUpdate: false, editableFields: [] } } },
  });
});

const updateTaskFields = `mutation UpdateTaskFields($input: TaskUpdateFieldsInput!) {
  tasks { updateFields(input: $input) {
    task { id fields { field { id } valueJson } }
    historyLine { reason changes { field oldValue newValue } }
    error { __typename }
  } }
}`;

const readTaskFields = `query TaskFields($id: ID!) {
  task(id: $id) {
    fields { field { id label type } customFieldType valueJson }
    access { canUpdate editableFields }
    history { edges { node { reason changes { field oldValue newValue } } } }
  }
}`;

const taskRecordHistory = `query TaskRecordHistory($id: ID!) {
  recordHistory(recordType: "TASK", recordId: $id) {
    edges { node { reason changes { field oldValue newValue } } }
  }
}`;
