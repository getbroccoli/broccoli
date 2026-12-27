import { expect, signInEmployee, test } from "#test/support";

type Browser = Awaited<ReturnType<typeof signInEmployee>>["browser"];
interface RunDetails {
  run: { status: string };
  steps: [{ title: string; status: string; result: object | null; task: { id: string } }];
}

test("an admin builds, previews and publishes a process whose run an employee starts and finishes", async ({
  env,
}) => {
  await env.seed.owner();
  const admin = await signInEmployee(env, "Avery", ["ADMIN"]);
  const employee = await signInEmployee(env, "Robin");
  const definition = accessRequest(admin.id);

  const processKey = await createProcess(admin.browser);
  const { preview, problems } = await read<{ preview: { tasks: object[] }; problems: object[] }>(
    admin.browser,
    previewQuery,
    "processPreview",
    {
      input: {
        definitionJson: definition,
        day: "2027-01-04",
        subjectFirstName: "Alex",
        managerId: null,
        recordDatesJson: {},
        valuesJson: { app: "Payroll" },
        answersJson: {},
      },
    },
  );
  expect(problems).toEqual([]);
  expect(preview.tasks).toEqual([
    { title: "Allow Payroll?", assigneeId: admin.id, dueOn: "2027-01-06" },
  ]);
  expect(await runs(admin.browser, processKey)).toEqual([]);

  await publish(admin.browser, processKey, definition);
  expect(
    await read(employee.browser, "{ processStartForms { processKey } }", "processStartForms"),
  ).toEqual([{ processKey }]);
  const { runId, error } = await change<{ runId: string; error: null }>(
    employee.browser,
    "sendProcessStartForm",
    "ProcessStartFormSendInput",
    "runId error { __typename }",
    { processKey, employeeId: null, answersJson: { app: "Payroll" } },
  );
  expect(error).toBeNull();

  const [step] = (await run(admin.browser, runId)).steps;
  await admin.browser.graphql(
    "mutation Done($input: TaskMarkDoneInput!) { tasks { markDone(input: $input) { error { __typename } } } }",
    { input: { id: step.task.id, result: { code: "yes", comment: "Until March" } } },
  );

  expect(await run(admin.browser, runId)).toEqual({
    run: { status: "FINISHED" },
    steps: [
      {
        title: "Allow Payroll?",
        status: "STEP_COMPLETED",
        result: { code: "yes", label: "Allow", comment: "Until March" },
        task: { id: step.task.id, isOpen: false },
      },
    ],
  });
});

test("refuses to move a deadline of a run that was not previewed", async ({ env }) => {
  await env.seed.owner();
  const admin = await signInEmployee(env, "Avery", ["ADMIN"]);
  const processKey = await createProcess(admin.browser);
  await publish(admin.browser, processKey, accessRequest(admin.id));
  const { runId } = await change<{ runId: string }>(
    admin.browser,
    "sendProcessStartForm",
    "ProcessStartFormSendInput",
    "runId",
    { processKey, employeeId: null, answersJson: { app: "Payroll" } },
  );
  const [step] = (await run(admin.browser, runId)).steps;

  const changes = "processRunDeadlineChanges(runId: $id) { taskId }";
  expect(
    await read(
      admin.browser,
      `query Changes($id: ID!) { ${changes} }`,
      "processRunDeadlineChanges",
      { id: runId },
    ),
  ).toEqual([]);
  expect(
    await change(
      admin.browser,
      "changeProcessRunDeadlines",
      "ProcessRunDeadlinesInput",
      "run { run { id } } error { __typename }",
      { runId, changes: [{ taskId: step.task.id, to: "2027-02-01" }] },
    ),
  ).toEqual({ run: null, error: { __typename: "ConflictError" } });
});

test("names a role held by nobody instead of previewing it", async ({ env }) => {
  await env.seed.owner();
  const { browser } = await signInEmployee(env, "Avery", ["ADMIN"]);
  const input = {
    definitionJson: accessRequest("not-an-id"),
    day: "2027-01-04",
    subjectFirstName: "Alex",
    managerId: null,
    recordDatesJson: {},
    valuesJson: { app: "Payroll" },
    answersJson: {},
  };

  expect(await read(browser, previewQuery, "processPreview", { input })).toEqual({
    problems: [{ code: "PERSON_UNKNOWN" }],
    preview: null,
  });
});

test("an employee without the permission cannot open the process builder", async ({ env }) => {
  await env.seed.owner();
  const { browser } = await signInEmployee(env, "Robin");

  const response = await browser.graphql("{ processes { key } }");

  expect(await response.json()).toMatchObject({ errors: [{ extensions: { code: "FORBIDDEN" } }] });
});

const previewQuery = `query Preview($input: ProcessPreviewInput!) {
  processPreview(input: $input) {
    problems { code }
    preview { tasks { title assigneeId dueOn } }
  }
}`;

/** Asked through a form: one decision, with the app it names. */
function accessRequest(approverId: string) {
  return {
    subject: { recordType: "employee" },
    trigger: {
      kind: "on_form",
      about: "person_starting",
      fields: [{ key: "app", label: "App", kind: "text", required: true }],
    },
    roles: [{ key: "it", name: "IT", employeeId: approverId }],
    steps: [
      {
        key: "decide",
        kind: "task",
        after: [],
        join: "all",
        task: {
          assignee: { kind: "process_role", role: "it" },
          title: "Allow {event.app}?",
          description: null,
          due: { amount: 2, unit: "calendar_days" },
          resultForm: {
            kind: "choice",
            display: "buttons",
            options: [
              { code: "yes", label: "Allow", commentRequired: false },
              { code: "no", label: "Refuse", commentRequired: true },
            ],
          },
          askedBy: null,
        },
      },
    ],
    outcome: null,
    approval: null,
  };
}

async function createProcess(browser: Browser): Promise<string> {
  const { process } = await change<{ process: { key: string } }>(
    browser,
    "createProcess",
    "ProcessCreateInput",
    "process { key }",
    { name: "Access request" },
  );
  return process.key;
}

async function publish(browser: Browser, processKey: string, definitionJson: object) {
  const state = "process { isOn publishedVersion } error { __typename }";
  await change(browser, "saveProcessDraft", "ProcessDraftSaveInput", state, {
    processKey,
    name: "Access request",
    description: "",
    definitionJson,
  });
  await change(browser, "publishProcess", "ProcessKeyInput", state, { processKey });
  expect(await change(browser, "turnProcessOn", "ProcessKeyInput", state, { processKey })).toEqual({
    process: { isOn: true, publishedVersion: 1 },
    error: null,
  });
}

function runs(browser: Browser, processKey: string) {
  const query = "query Runs($key: ID!) { processRuns(processKey: $key) { id } }";
  return read(browser, query, "processRuns", { key: processKey });
}

function run(browser: Browser, id: string) {
  const query = `query Run($id: ID!) {
    processRun(id: $id) {
      run { status }
      steps { title status result { code label comment } task { id isOpen } }
    }
  }`;
  return read<RunDetails>(browser, query, "processRun", { id });
}

async function change<T>(
  browser: Browser,
  name: string,
  inputType: string,
  fields: string,
  input: object,
): Promise<T> {
  const mutation = `mutation Change($input: ${inputType}!) {
    processes { ${name}(input: $input) { ${fields} } }
  }`;
  const changed = await read<Record<string, T>>(browser, mutation, "processes", { input });
  return changed[name]!;
}

async function read<T>(
  browser: Browser,
  query: string,
  field: string,
  variables: object = {},
): Promise<T> {
  const response = await browser.graphql(query, { ...variables });
  const { data, errors } = (await response.json()) as {
    data: Record<string, T>;
    errors?: unknown;
  };
  expect(errors).toBeUndefined();
  return data[field]!;
}
