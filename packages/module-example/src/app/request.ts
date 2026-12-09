import type { ManualProcessDeclaration, PageDeclaration } from "@getbroccoli/sdk/processes";

export const requestProcess: ManualProcessDeclaration = {
  key: "request",
  trigger: {
    kind: "manual",
    visibility: ["public"],
    embedFrom: ["https://acme.example"],
  },
  steps: [
    {
      key: "request",
      kind: "page",
      page: "request",
      results: ["send"],
      values: { name: "/request/name", email: "/request/email", details: "/request/details" },
    },
    {
      key: "create",
      kind: "action",
      after: [{ step: "request", when: { result: "send" } }],
      action: {
        name: "acme.example.createRequest",
        params: {
          name: { $step: "request.values.name" },
          email: { $step: "request.values.email" },
          details: { $step: "request.values.details" },
        },
      },
    },
  ],
};

export const requestPage: PageDeclaration = {
  id: "request",
  title: "Send a request",
  catalog: "^0.1.4",
  spec: {
    root: "page",
    elements: {
      page: {
        type: "Page",
        props: { title: "Send a request" },
        children: ["form", "send"],
      },
      form: {
        type: "InputForm",
        props: {
          inputs: [
            { name: "name", label: "Your name", kind: "text", required: true },
            { name: "email", label: "Email", kind: "email", required: true },
            { name: "details", label: "What do you need?", kind: "long_text", required: true },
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
