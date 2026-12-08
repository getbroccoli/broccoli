import { assert, expect, it } from "vitest";
import { parsePageSpec } from "@broccoli/web-sdk/pages";

import type { CheckedPageStep, CheckedStep } from "./checkManualProcesses";
import { createScreenRuns, ownerOf, resolvedParam, type ScreenRunStarter } from "./index";
import { checkedSteps } from "./pageSteps";

it.for([
  { name: "omitted", state: {}, values: {} },
  { name: "explicitly null", state: { form: { driver: null } }, values: { driver: null } },
])("requires a loaded driver for Save and keeps the $name value on Back", ({ state, values }) => {
  const { runs, id } = start([a, b, save]);
  expect(runs.giveResult("ana", id, { visit: 1, result: "save", state: {} })).toEqual({
    outcome: "value_missing",
    value: "driver",
  });

  const back = runs.giveResult("ana", id, { visit: 1, result: "back", state });
  assert(back.outcome === "visit_opened");
  expect(back.visit.state.steps.a!.values).toStrictEqual(values);
});

it.for([
  {
    name: "omitted",
    state: {},
    values: {},
    expected: { outcome: "value_missing", value: "driver" },
  },
  {
    name: "explicitly null",
    state: { form: { driver: null } },
    values: { driver: null },
    expected: { outcome: "change_planned" },
  },
])(
  "checks an $name driver from an earlier visit when Save reads it",
  ({ state, values, expected }) => {
    const { runs, id } = start([a, b, save]);
    const next = runs.giveResult("ana", id, { visit: 1, result: "next", state });
    assert(next.outcome === "visit_opened");
    expect.soft(next.visit.state.steps.a!.values).toStrictEqual(values);

    expect(runs.giveResult("ana", id, { visit: 2, result: "save", state: {} })).toMatchObject(
      expected,
    );
  },
);

it("refuses Save when a list and a form share the omitted driver", () => {
  const shared = { ...a, values: { driver: { ...driver, selected: true } } } as const;
  const { runs, id } = start([shared, b, save]);
  expect(runs.giveResult("ana", id, { visit: 1, result: "save", state: {} })).toMatchObject({
    outcome: "value_missing",
    value: "driver",
  });
});

it("allows Save to read a driver from a form step never visited", () => {
  const { runs, id } = start([b, a, save]);
  const result = runs.giveResult("ana", id, { visit: 1, result: "save", state: {} });
  assert(result.outcome === "change_planned");
  expect(resolvedParam(save.action.params.driverId, result.change.latestValues, "job")).toBeNull();
});

it("refuses a blank required public input even when the step does not return it", () => {
  const result = sendPublicForm("   ");
  expect(result).toMatchObject({ outcome: "value_unfit", value: "/request/name" });
});

it("stores only the returned note when the visitor fills the required name", () => {
  const result = sendPublicForm("Jo");
  assert(result.outcome === "change_planned");
  expect(result.change.visits[0]!.values).toEqual({ note: "Oil change" });
});

const page: CheckedPageStep["page"] = {
  title: "Job",
  spec: {
    root: "page",
    elements: { page: { type: "Page", props: { title: "Job" }, children: [] } },
  },
};
const driver = { path: "/form/driver", recordType: "employee", form: true } as const;
const a = {
  key: "a",
  assignee: null,
  page,
  next: { next: "b", back: "b", save: "save" },
  values: { driver },
};
const b = { key: "b", assignee: null, page, next: { save: "save", back: "a" }, values: {} };
const save = {
  key: "save",
  action: { name: "test.save", params: { driverId: { $step: "a.values.driver" } } },
  next: null,
};

function start(
  steps: CheckedStep[],
  starter: ScreenRunStarter = { userId: "ana", employeeId: null },
) {
  const runs = createScreenRuns({
    now: () => new Date(0),
    newId: () => "run",
    canonicalId: (_type, id) => id,
  });
  const { screenRunId: id } = runs.start(starter, steps, null);
  return { runs, id };
}

function sendPublicForm(name: string) {
  const { spec, problem } = parsePageSpec(
    {
      root: "form",
      elements: {
        form: {
          type: "InputForm",
          props: {
            state: { $bindState: "/request" },
            inputs: [
              { name: "name", label: "Name", kind: "text", required: true },
              { name: "note", label: "Note", kind: "text" },
            ],
          },
        },
      },
    },
    { kind: "process" },
  );
  assert(spec, problem ?? "Expected a valid form");
  const steps = checkedSteps(
    [
      {
        key: "request",
        kind: "page",
        page: "form",
        results: ["send"],
        values: { note: "/request/note" },
      },
      {
        key: "save",
        kind: "action",
        after: ["request"],
        action: { name: "test.save", params: {} },
      },
    ],
    new Map([["form", { title: "Request", spec }]]),
  );
  if (typeof steps === "string") throw new Error(steps);
  const starter = { publicVisitor: { visitorId: "jo", processId: "example/request" } };
  const { runs, id } = start(steps, starter);
  return runs.giveResult(ownerOf(starter), id, {
    visit: 1,
    result: "send",
    state: { request: { name, note: "Oil change" } },
  });
}
