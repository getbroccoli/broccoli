import type { ManualProcessDeclaration, PageDeclaration } from "@broccoli/sdk/processes";

/**
 * A form on the fleet's public link, which customers can also embed on their own site: anyone
 * sends a service request without signing in, and the request is stored with them as its author.
 */
export const serviceRequestProcess: ManualProcessDeclaration = {
  key: "service-request",
  trigger: {
    kind: "manual",
    visibility: ["public"],
    embedFrom: ["https://acme.example"],
  },
  steps: [
    {
      key: "request",
      kind: "page",
      page: "service-request",
      results: ["send"],
      values: { name: "/request/name", email: "/request/email", details: "/request/details" },
    },
    {
      key: "create",
      kind: "action",
      after: [{ step: "request", when: { result: "send" } }],
      action: {
        name: "acme.fleet.createRequest",
        params: {
          name: { $step: "request.values.name" },
          email: { $step: "request.values.email" },
          details: { $step: "request.values.details" },
        },
      },
    },
  ],
};

/** Who asks and what for, and Send; it reads nothing, as every public page. */
export const serviceRequestPage: PageDeclaration = {
  id: "service-request",
  title: "Request a service",
  catalog: "^0.1.3",
  spec: {
    root: "page",
    elements: {
      page: {
        type: "Page",
        props: { title: "Request a service" },
        children: ["intro", "form", "send"],
      },
      intro: {
        type: "Text",
        props: { text: "Tell us what your truck needs and how to reach you." },
      },
      form: {
        type: "RecordForm",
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
