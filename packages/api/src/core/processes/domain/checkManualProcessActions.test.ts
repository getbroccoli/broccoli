import { expect, it } from "vitest";
import { z } from "zod";
import type { ManualProcessDeclaration, PageDeclaration } from "@getbroccoli/sdk/processes";
import type { RecordTypeRegistration } from "@getbroccoli/sdk/records";

import {
  backButton,
  board,
  boardStep,
  dispatch,
  fleet,
  job,
  jobStep,
  selectedJob,
} from "#test/support";
import { checkManualProcesses } from "./index";

it("accepts a form's driver as the input to the action after Save", () => {
  const reassign = { ...jobStep, results: ["back", "save"], values: { driver: "/form/driver" } };
  const save = { ...saveStep, action: { name, params: { note: { $step: "job.values.driver" } } } };
  const [process] = check(
    [{ ...boardStep, after: [...boardStep.after, "save"] }, reassign, save],
    [board(), job({ details: form("driver") })],
  );
  const step = process!.steps[1]!;
  expect("values" in step && step.values.driver).toEqual({
    path: "/form/driver",
    recordType: "employee",
    form: true,
  });
});

it("keeps the selection check when a person form and an employee list fill the same path", () => {
  const path = "/form/driver";
  const page = job({
    page: { type: "Page", props: { title: "Job" }, children: ["form", "employees"] },
    form: form("driver"),
    employees: {
      type: "RecordList",
      props: { recordType: "employee", columns: ["reference"], selection: { $bindState: path } },
    },
  });
  const types: Record<string, RecordTypeRegistration> = fleet().recordTypes!;
  const module = fleet({
    recordTypes: { ...types, employee: types["acme.fleet.Job"]! },
    processes: [{ ...dispatch, steps: [boardStep, { ...jobStep, values: { driver: path } }] }],
    pages: [board(), page],
  });

  const [process] = checkManualProcesses([module], actions);
  const step = process!.steps[1]!;
  expect("values" in step && step.values.driver).toEqual({
    path,
    recordType: "employee",
    selected: true,
    form: true,
  });
});

it("refuses an unregistered action", () => {
  expect(() =>
    check([pick, { ...saveStep, after: ["board"], action: { name: "missing", params: {} } }]),
  ).toThrow(
    new Error(
      "Module acme.fleet: process dispatch step save runs action missing, which no module registers.",
    ),
  );
});

it("refuses a value the named page step does not return", () => {
  expect(() => read("board.values.driver")).toThrow(
    new Error(
      "Module acme.fleet: process dispatch step save reads board.values.driver, which step board does not return.",
    ),
  );
});

it("refuses a malformed step reference", () => {
  expect(() => read("board.jobId")).toThrow(
    new Error(
      "Module acme.fleet: process dispatch step save reads $step board.jobId, which is not <step>.values.<name>.",
    ),
  );
});

it("refuses a process whose first step is an action", () => {
  expect(() =>
    check([
      { ...saveStep, after: [] },
      { ...pick, after: ["save"] },
    ]),
  ).toThrow(
    new Error(
      "Module acme.fleet: process dispatch step save is an action step, but a process opens on a page step.",
    ),
  );
});

it("accepts an event process that opens on an action step", () => {
  const event = "acme.fleet.job_updated";
  const module = fleet({
    processes: [
      {
        key: "dispatch",
        trigger: { kind: "on_event", event },
        subject: { recordType: "acme.fleet.Job" },
        steps: [{ ...saveStep, after: [] }],
      },
    ],
  });
  const triggeringEvents = {
    [event]: {
      recordType: "acme.fleet.Job",
      recordIds: () => ["job-1"],
      payloadFor: (payload: unknown) => payload,
    },
  };

  expect(checkManualProcesses([module], actions, triggeringEvents)).toHaveLength(1);
});

it("refuses a loop through action steps only", () => {
  expect(() =>
    check([
      pick,
      { ...saveStep, after: ["again"] },
      { ...saveStep, key: "again", after: ["save"] },
    ]),
  ).toThrow(
    new Error("Module acme.fleet: process dispatch steps save, again loop without a page step."),
  );
});

it("refuses a result condition on an action", () => {
  expect(() =>
    check([
      pick,
      { ...saveStep, after: ["board"] },
      { ...jobStep, after: [{ step: "save", when: { result: "done" } }] },
    ]),
  ).toThrow(
    new Error(
      "Module acme.fleet: process dispatch step job follows result done of step save, which that step does not offer.",
    ),
  );
});

it("refuses two steps following the same action", () => {
  expect(() =>
    check([
      pick,
      { ...saveStep, after: ["board"] },
      { ...jobStep, after: ["save"] },
      { ...jobStep, key: "other", after: ["save"] },
    ]),
  ).toThrow(
    new Error("Module acme.fleet: process dispatch step save leads to both steps job and other."),
  );
});

it("accepts a form's Markdown field as text for the action after Save", () => {
  const edit = { ...jobStep, results: ["back", "save"], values: { notes: "/form/description" } };
  const [process] = check(
    [{ ...boardStep, after: [...boardStep.after, "save"] }, edit, saveStep],
    [board(), job({ details: form("description") })],
  );
  const step = process!.steps[1]!;
  expect("values" in step && step.values.notes).toEqual({
    path: "/form/description",
    recordType: null,
    form: true,
    markdown: true,
  });
});

it.each(["reference", "stops", "truck", "members"])(
  "refuses process form field %s that is neither a person nor Markdown",
  (field) => {
    expect(() => check(dispatch.steps, [board(), job({ details: form(field) })])).toThrow(
      new Error(
        `Module acme.fleet: page job element details shows field ${field} in a form, which is neither a person nor a Markdown field.`,
      ),
    );
  },
);

it("refuses a form field the record port does not describe", () => {
  expect(() => check(dispatch.steps, [board(), job({ details: form("unknown") })])).toThrow(
    new Error(
      "Module acme.fleet: page job element details shows field unknown, which acme.fleet.Job does not describe.",
    ),
  );
});

it("refuses a button requiring update of a record without a reachable port", () => {
  const back = {
    ...backButton,
    props: {
      ...backButton.props,
      requires: { ...selectedJob, recordType: "acme.other.Job", access: "update" },
    },
  };
  expect(() => check(dispatch.steps, [board(), job({ back })])).toThrow(
    new Error(
      "Module acme.fleet: page job element back requires update of record type acme.other.Job, which has no record port in the module or a module it depends on.",
    ),
  );
});

it("keeps a declared __proto__ value as the board's own value for the next action", () => {
  const [process] = read(
    "board.values.__proto__",
    Object.fromEntries([["__proto__", "/selected/jobId"]]),
  );
  const first = process!.steps[0]!;
  expect("values" in first && Object.hasOwn(first.values, "__proto__")).toBe(true);
});

it("refuses an inherited name as a returned value", () => {
  expect(() => read("board.values.toString")).toThrow(
    new Error(
      "Module acme.fleet: process dispatch step save reads board.values.toString, which step board does not return.",
    ),
  );
});

it("refuses a literal the action's schema rejects", () => {
  expect(() =>
    check([pick, { ...saveStep, after: ["board"], action: { name, params: { note: 12 } } }]),
  ).toThrow(
    new Error(
      "Module acme.fleet: process dispatch step save gives action test.record_call param note a value its schema refuses.",
    ),
  );
});

it("refuses literal params whose combination fails the action schema", () => {
  const step = { ...saveWithoutParams, action: { name, params: { from: 5, to: 1 } } };
  const module = fleet({ processes: [{ ...dispatch, steps: [pick, step] }] });
  const params = z.object({ from: z.number(), to: z.number() }).refine(({ from, to }) => from < to);
  expect(() => checkManualProcesses([module], { [name]: { ...actions[name], params } })).toThrow(
    new Error(
      "Module acme.fleet: process dispatch step save gives action test.record_call params its schema refuses.",
    ),
  );
});

it("refuses an action that omits its required note", () => {
  expect(() => check([pick, saveWithoutParams])).toThrow(
    new Error(
      "Module acme.fleet: process dispatch step save gives action test.record_call no param note, which its schema requires.",
    ),
  );
});

it("accepts an action that omits its optional note", () => {
  const module = fleet({ processes: [{ ...dispatch, steps: [pick, saveWithoutParams] }] });
  const registration = { ...actions[name], params: z.object({ note: z.string().optional() }) };
  expect(checkManualProcesses([module], { [name]: registration })).toHaveLength(1);
});

it("refuses a param the action does not take", () => {
  expect(() =>
    check([
      pick,
      { ...saveStep, after: ["board"], action: { name, params: { note: "done", extra: true } } },
    ]),
  ).toThrow(
    new Error(
      "Module acme.fleet: process dispatch step save gives action test.record_call param extra, which the action does not take.",
    ),
  );
});

it("lets a later step read the id an action creates", () => {
  const create = {
    ...saveStep,
    key: "create",
    after: ["board"],
    action: { name: "test.create", params: {} },
  };
  expect(check([pick, create, readCreatedId])).toHaveLength(1);
});

it("refuses recordId from an action that declares no created record", () => {
  expect(() =>
    check([pick, { ...saveStep, key: "create", after: ["board"] }, readCreatedId]),
  ).toThrow(
    new Error(
      "Module acme.fleet: process dispatch step save reads create.values.recordId, which step create does not return.",
    ),
  );
});

const name = "test.record_call";
const pick = { ...boardStep, after: [] };
const saveStep = {
  key: "save",
  kind: "action",
  after: [{ step: "job", when: { result: "save" } }],
  action: { name, params: { note: "done" } },
} as const;
const readCreatedId = {
  ...saveStep,
  after: ["create"],
  action: { name, params: { note: { $step: "create.values.recordId" } } },
};
const saveWithoutParams = { ...saveStep, after: ["board"], action: { name, params: {} } };
const actions = {
  [name]: { params: z.object({ note: z.string() }), run: () => Promise.resolve() },
  "test.create": { creates: "acme.fleet.Job", params: z.object({}), run: () => Promise.resolve() },
};

function check(
  steps: ManualProcessDeclaration["steps"],
  pages: PageDeclaration[] = [board(), job()],
) {
  return checkManualProcesses([fleet({ processes: [{ ...dispatch, steps }], pages })], actions);
}

function read(path: string, values: Readonly<Record<string, string>> = boardStep.values) {
  return check([
    { ...pick, values },
    { ...saveStep, after: ["board"], action: { name, params: { note: { $step: path } } } },
  ]);
}

function form(field: string) {
  return {
    type: "RecordForm",
    props: { ...selectedJob, fields: [field], state: { $bindState: "/form" } },
  };
}
