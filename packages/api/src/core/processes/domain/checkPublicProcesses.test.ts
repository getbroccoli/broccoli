import { expect, it } from "vitest";
import type { ManualProcessDeclaration, ManualTrigger } from "@getbroccoli/sdk/processes";

import { board, dispatch, fleet, jobList, selectedJob } from "#test/support";
import { checkManualProcesses } from "./index";

it("accepts public-only visibility and resolves the default public limits", () => {
  expect(check({ visibility: ["public"] })).toMatchObject([
    {
      visibility: ["public"],
      embedFrom: [],
      publicLimits: {
        requestsPerAddressPerMinute: 30,
        requestsPerProcessPerMinute: 300,
      },
    },
  ]);
});

it("resolves explicitly undefined public limits to their defaults", () => {
  const [process] = check({
    visibility: ["public"],
    publicLimits: {
      requestsPerAddressPerMinute: undefined,
      requestsPerProcessPerMinute: undefined,
    },
  });

  expect(process!.publicLimits).toEqual({
    requestsPerAddressPerMinute: 30,
    requestsPerProcessPerMinute: 300,
  });
});

it.for(["body", "menu"])("accepts a public page with a Send button in the %s", (location) => {
  const menu = location === "menu";
  const page = {
    ...board(),
    spec: {
      root: "page",
      elements: {
        page: {
          type: "Page",
          props: { title: "Jobs today" },
          children: ["section"],
          ...(menu ? { slots: { actions: ["more"] } } : {}),
        },
        section: {
          type: "Section",
          props: {},
          children: menu ? ["intro", "copy", "form"] : ["intro", "copy", "form", "send"],
        },
        ...(menu ? { more: { type: "Menu", props: {}, children: ["send"] } } : {}),
        intro: { type: "Text", props: { text: "Send a request" } },
        copy: { type: "Text", props: { text: { $state: "/request/name" } } },
        form: {
          type: "InputForm",
          props: {
            inputs: [
              { name: "name", label: "Name", kind: "text" },
              { name: "email", label: "Email", kind: "email" },
              { name: "details", label: "Details", kind: "long_text" },
            ],
            state: { $bindState: "/request" },
          },
        },
        send: {
          type: "Button",
          props: { label: "Send" },
          on: { press: { action: "result", params: { code: "send" } } },
        },
      },
    },
  };
  const process = {
    ...dispatch,
    trigger: { kind: "manual", visibility: ["public"] },
    steps: [{ ...step, results: ["send"], values: { name: "/request/name" } }],
  } satisfies ManualProcessDeclaration;
  expect(checkManualProcesses([fleet({ processes: [process], pages: [page] })])).toMatchObject([
    { key: "dispatch" },
  ]);
});

it("refuses a returned value whose state path two inputs fill", () => {
  const name = { name: "name", label: "Name", kind: "text" };
  const forms = {
    contact: inputForm("/request", [{ ...name, required: true }]),
    referral: inputForm("/request", [name]),
  };

  expect(() => checkForms(["public"], forms, { name: "/request/name" })).toThrow(
    refusal("step board shows page board, whose two inputs write /request/name"),
  );
});

it("counts only shown inputs toward the public request size", () => {
  const form = inputForm("/request", [{ name: "name", label: "Name", kind: "text" }]);
  expect(() => checkForms(["public"], { form, ...longTextForms() }, {}, ["form"])).not.toThrow();
});

it("accepts a shown input when an orphan input writes the same path", () => {
  const form = inputForm("/request", [{ name: "name", label: "Name", kind: "text" }]);
  expect(() =>
    checkForms(["public"], { form, orphan: form }, { name: "/request/name" }, ["form"]),
  ).not.toThrow();
});

it("refuses public inputs that at their longest do not fit one request", () => {
  expect(() => checkForms(["public"], longTextForms())).toThrow(
    refusal(
      "step board shows page board, whose inputs at their longest do not fit one public request of 32 KiB",
    ),
  );
});

it("accepts consecutive public pages when each page's own inputs fit one request", () => {
  const note = { name: "note", label: "Note", kind: "long_text", required: true };
  const pages = ["first", "second"].map((id) => ({
    ...board(),
    id,
    spec: {
      root: "section",
      elements: {
        section: { type: "Section", props: {}, children: ["form", "done"] },
        form: inputForm(`/${id}`, [note]),
        done: {
          type: "Button",
          props: { label: "Done" },
          on: { press: { action: "result", params: { code: "done" } } },
        },
      },
    },
  }));
  const process = {
    ...dispatch,
    trigger: { kind: "manual", visibility: ["public"] },
    steps: [
      {
        kind: "page",
        key: "first",
        page: "first",
        results: ["done"],
        values: { note: "/first/note" },
      },
      {
        kind: "page",
        key: "second",
        page: "second",
        after: ["first"],
        results: ["done"],
        values: { note: "/second/note" },
      },
    ],
  } satisfies ManualProcessDeclaration;

  expect(() => checkManualProcesses([fleet({ pages, processes: [process] })])).not.toThrow();
});

it("accepts the same long text inputs on an in-app-only process", () => {
  expect(checkForms(["in_app"], longTextForms())).toMatchObject([{ key: "dispatch" }]);
});

it("keeps a record list available to an in-app process", () => {
  expect(check({ visibility: ["in_app"] }, jobList)).toMatchObject([{ key: "dispatch" }]);
});

it("refuses a result code longer than a public request carries", () => {
  const pageStep = { ...step, results: [longCode] };
  expect(() => check({ visibility: ["public"] }, longResultButton, pageStep)).toThrow(
    refusal(
      `step board gives result ${longCode}, longer than the 100 characters a public request carries`,
    ),
  );
});

it("accepts a 101-character result code on an in-app-only page", () => {
  expect(() =>
    check({ visibility: ["in_app"] }, longResultButton, { ...step, results: [longCode] }),
  ).not.toThrow();
});

it("refuses an unknown visibility even alongside in_app", () => {
  expect(() => check({ visibility: ["in_app", "other" as never] })).toThrow(
    refusal("must be visible in_app, public or both"),
  );
});

it.for([["public"], ["in_app", "public"]] as const)(
  "refuses an assigned page with visibility %j",
  (visibility) => {
    const assigned = { ...step, results: ["done"], assignee: { kind: "workspace_owner" } } as const;
    const done = {
      type: "Button",
      props: { label: "Done" },
      on: { press: { action: "result", params: { code: "done" } } },
    };
    expect(() => check({ visibility }, done, assigned)).toThrow(
      refusal("step board has an assignee, but a public process's pages are for its visitor"),
    );
  },
);

it.for([
  jobList,
  { type: "History", props: selectedJob },
  { type: "RecordDetail", props: { ...selectedJob, fields: ["driver"] } },
  { type: "Field", props: { ...selectedJob, field: "reference" } },
  { type: "Status", props: { ...selectedJob, field: "status" } },
  { type: "Markdown", props: { ...selectedJob, field: "description" } },
  {
    type: "RecordForm",
    props: { ...selectedJob, fields: ["driver"], state: { $bindState: "/form" } },
  },
  { type: "Button", props: { label: "Edit", requires: { ...selectedJob, access: "update" } } },
  { type: "Button", props: { label: "Delete", requires: { ...selectedJob, access: "delete" } } },
  { type: "TaskList", props: {} },
  { type: "Progress", props: { ...selectedJob, done: "stops", total: "stops" } },
])("refuses a public page that reads records through $type", (element) => {
  expect(() => check({ visibility: ["in_app", "public"] }, element)).toThrow(
    refusal(
      "step board shows page board, whose element list reads records, which a public page may not",
    ),
  );
});

it.for(["http://acme.example", "https://acme.example/form", "https://*.acme.example"])(
  "refuses to embed from %s",
  (origin) => {
    expect(() => check({ visibility: ["public"], embedFrom: [origin] })).toThrow(
      refusal(`embeds from ${origin}, which is not an HTTPS origin such as https://acme.example`),
    );
  },
);

it.for([
  { embedFrom: ["https://acme.example"] },
  { publicLimits: { requestsPerAddressPerMinute: 2 } },
])("refuses public link settings %j on an in-app-only process", (settings) => {
  expect(() => check({ visibility: ["in_app"], ...settings })).toThrow(
    refusal("has public link settings, but is not public"),
  );
});

it.for([
  { limit: "requestsPerAddressPerMinute", value: 31, max: 30 },
  { limit: "requestsPerAddressPerMinute", value: 0, max: 30 },
  { limit: "requestsPerProcessPerMinute", value: 301, max: 300 },
  { limit: "requestsPerProcessPerMinute", value: 1.5, max: 300 },
])("refuses $limit set to $value", ({ limit, value, max }) => {
  expect(() => check({ visibility: ["public"], publicLimits: { [limit]: value } })).toThrow(
    refusal(`has public limit ${limit} ${value}, which is not a whole number from 1 to ${max}`),
  );
});

const longCode = "x".repeat(101);
const longResultButton = {
  type: "Button",
  props: { label: "Send" },
  on: { press: { action: "result", params: { code: longCode } } },
};
const step = { key: "board", kind: "page", page: "board" } as const;

function check(
  settings: Omit<ManualTrigger, "kind">,
  element: unknown = { type: "Text", props: { text: "Hello" } },
  pageStep: ManualProcessDeclaration["steps"][number] = step,
) {
  const process = {
    ...dispatch,
    trigger: { kind: "manual", ...settings },
    steps: [pageStep],
  } satisfies ManualProcessDeclaration;
  return checkManualProcesses([fleet({ processes: [process], pages: [board(element)] })]);
}

function refusal(reason: string) {
  return new Error(`Module acme.fleet: process dispatch ${reason}.`);
}

function checkForms(
  visibility: ManualTrigger["visibility"],
  forms: Record<string, unknown>,
  values: Record<string, string> = {},
  children = Object.keys(forms),
) {
  const page = {
    ...board(),
    spec: {
      root: "page",
      elements: {
        page: { type: "Page", props: { title: "Jobs today" }, children },
        ...forms,
      },
    },
  };
  const process = {
    ...dispatch,
    trigger: { kind: "manual", visibility },
    steps: [{ ...step, values }],
  } satisfies ManualProcessDeclaration;
  return checkManualProcesses([fleet({ processes: [process], pages: [page] })]);
}

function inputForm(path: string, inputs: readonly unknown[]) {
  return { type: "InputForm", props: { state: { $bindState: path }, inputs } };
}

function longTextForms() {
  const inputs = Array.from({ length: 20 }, (_, i) => ({
    name: `note${i + 1}`,
    label: `Note ${i + 1}`,
    kind: "long_text",
  }));
  return {
    history: inputForm("/history", inputs),
    service: inputForm("/service", inputs),
    followUp: inputForm("/followUp", inputs),
  };
}
