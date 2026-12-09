import { expect, it } from "vitest";
import type { ManualProcessDeclaration } from "@getbroccoli/sdk/processes";

import {
  backButton,
  board,
  boardStep,
  dispatch,
  fleet,
  job,
  jobList,
  jobStep,
} from "#test/support";

import { checkManualProcesses } from "./index";

it("checks the board and job visits of Dispatch with their next steps and selected values", () => {
  expect(checkManualProcesses([fleet()])).toMatchObject([
    {
      steps: [
        {
          key: "board",
          page: { title: "Jobs today" },
          next: { open: "job" },
          values: { jobId: { path: "/selected/jobId", recordType: "acme.fleet.Job" } },
        },
        { key: "job", page: { title: "Job" }, next: { back: "board" }, values: {} },
      ],
    },
  ]);
});

it("ends the process on a result no step follows", () => {
  const steps = [{ ...boardStep, results: ["open", "done"] }, jobStep];
  const [process] = checkManualProcesses([fleet({ processes: [{ ...dispatch, steps }] })]);
  expect(process!.steps[0]!.next).toEqual({ open: "job", done: null });
});

it("follows every result of a step named alone", () => {
  const steps = [
    { ...boardStep, results: ["open", "resume"] },
    { ...jobStep, after: ["board"] },
  ];
  const [process] = checkManualProcesses([fleet({ processes: [{ ...dispatch, steps }] })]);
  expect(process!.steps[0]!.next).toEqual({ open: "job", resume: "job" });
});

it("lets a page step open another visit of itself", () => {
  const steps = [
    { kind: "page", key: "board", page: "board", results: ["refresh"], after: ["board"] },
  ] as const;
  const [process] = checkManualProcesses([
    fleet({
      processes: [{ ...dispatch, steps }],
      pages: [board(jobList)],
    }),
  ]);
  expect(process!.steps[0]!.next).toEqual({ refresh: "board" });
});

it("refuses duplicate step keys", () => {
  const steps = [boardStep, jobStep, boardStep];
  expect(() => checkManualProcesses([fleet({ processes: [{ ...dispatch, steps }] })])).toThrow(
    new Error("Module acme.fleet: process dispatch has two steps keyed board."),
  );
});

it("refuses a step that follows a missing step", () => {
  const steps = [boardStep, { ...jobStep, after: ["missing"] }];
  expect(() => checkManualProcesses([fleet({ processes: [{ ...dispatch, steps }] })])).toThrow(
    new Error(
      "Module acme.fleet: process dispatch step job follows step missing, which the process does not have.",
    ),
  );
});

it("refuses a step that follows an undeclared result", () => {
  const steps = [boardStep, { ...jobStep, after: [{ step: "board", when: { result: "close" } }] }];
  expect(() => checkManualProcesses([fleet({ processes: [{ ...dispatch, steps }] })])).toThrow(
    new Error(
      "Module acme.fleet: process dispatch step job follows result close of step board, which that step does not offer.",
    ),
  );
});

it("refuses a result followed by two steps", () => {
  const steps = [boardStep, jobStep, { ...jobStep, key: "other", after: ["board"] }];
  expect(() => checkManualProcesses([fleet({ processes: [{ ...dispatch, steps }] })])).toThrow(
    new Error(
      "Module acme.fleet: process dispatch step board offers result open, which leads to both steps job and other.",
    ),
  );
});

it("refuses a result given by a page but missing from its step", () => {
  const back = { ...backButton, on: { press: { action: "result", params: { code: "close" } } } };
  expect(() => checkManualProcesses([fleet({ pages: [board(), job({ back })] })])).toThrow(
    new Error(
      "Module acme.fleet: process dispatch step job shows page job, whose element back gives result close, which the step does not offer.",
    ),
  );
});

it("refuses a value whose path no list selects into", () => {
  const steps = [{ ...boardStep, values: { jobId: "/picked/jobId" } }, jobStep];
  expect(() => checkManualProcesses([fleet({ processes: [{ ...dispatch, steps }] })])).toThrow(
    new Error(
      "Module acme.fleet: process dispatch step board returns value jobId from /picked/jobId, which no list or form on page board fills.",
    ),
  );
});

it("refuses a step value selected only by a list unreachable from the page root", () => {
  const elements = {
    page: { type: "Page", props: { title: "Jobs today" }, children: [] },
    jobs: { ...jobList, props: { ...jobList.props, selection: { $bindState: "/selected/jobId" } } },
  };
  const page = { ...board(), spec: { root: "page", elements } };

  expect(() => checkManualProcesses([fleet({ pages: [page, job()] })])).toThrow(
    new Error(
      "Module acme.fleet: process dispatch step board returns value jobId from /selected/jobId, which no list or form on page board fills.",
    ),
  );
});

it("checks a step value selected by a list in the page's side slot", () => {
  const elements = {
    page: { type: "Page", props: { title: "Jobs today" }, children: [], slots: { side: ["jobs"] } },
    jobs: { ...jobList, props: { ...jobList.props, selection: { $bindState: "/selected/jobId" } } },
  };
  const page = { ...board(), spec: { root: "page", elements } };

  expect(checkManualProcesses([fleet({ pages: [page, job()] })])[0]!.steps[0]).toMatchObject({
    values: { jobId: { path: "/selected/jobId", recordType: "acme.fleet.Job" } },
  });
});

it("refuses a list on a process page that picks a field instead of the record's id", () => {
  const selection = { $bindState: "/selected/jobId" };
  const elements = {
    page: { type: "Page", props: { title: "Jobs today" }, children: ["jobs"] },
    jobs: { ...jobList, props: { ...jobList.props, selection, selectionField: "reference" } },
  };
  const page = { ...board(), spec: { root: "page", elements } };

  expect(() => checkManualProcesses([fleet({ pages: [page, job()] })])).toThrow(
    "element jobs picks field reference, which only an app page's list may pick",
  );
});

it("refuses a step value selected by lists of different record types", () => {
  const selection = { $bindState: "/selected/jobId" };
  const elements = {
    page: { type: "Page", props: { title: "Jobs today" }, children: ["jobs", "trucks"] },
    jobs: { ...jobList, props: { ...jobList.props, selection } },
    trucks: {
      type: "RecordList",
      props: { recordType: "acme.fleet.Truck", columns: ["plate"], selection },
    },
  };
  const page = { ...board(), spec: { root: "page", elements } };

  expect(() => checkManualProcesses([fleet({ pages: [page, job()] })])).toThrow(
    new Error(
      "Module acme.fleet: process dispatch step board returns value jobId from /selected/jobId, which lists of both acme.fleet.Job and acme.fleet.Truck select into.",
    ),
  );
});

it("refuses a loop without a page step", () => {
  const steps = [
    ...dispatch.steps,
    { key: "a", kind: "wait", after: ["b"] },
    { key: "b", kind: "wait", after: ["a"] },
  ] as unknown as ManualProcessDeclaration["steps"];
  expect(() => checkManualProcesses([fleet({ processes: [{ ...dispatch, steps }] })])).toThrow(
    new Error("Module acme.fleet: process dispatch steps a, b loop without a page step."),
  );
});

it("refuses a non-page step outside a loop", () => {
  const steps = [
    ...dispatch.steps,
    { key: "a", kind: "wait" },
  ] as unknown as ManualProcessDeclaration["steps"];
  expect(() => checkManualProcesses([fleet({ processes: [{ ...dispatch, steps }] })])).toThrow(
    new Error(
      "Module acme.fleet: process dispatch step a is a wait step, but a manual process has page and action steps only.",
    ),
  );
});
