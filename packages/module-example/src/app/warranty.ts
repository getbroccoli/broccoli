import type { ManualProcessDeclaration, PageDeclaration } from "@getbroccoli/sdk/processes";

/** An asset's warranty end: the page asks for it, then the action stores it on the asset; no menu entry. */
export const warrantyProcess: ManualProcessDeclaration = {
  key: "warranty",
  trigger: { kind: "manual", visibility: ["in_app"] },
  subject: { recordType: "acme.example.Asset" },
  steps: [
    {
      key: "warranty",
      kind: "page",
      page: "warranty",
      results: ["save"],
      values: { warrantyEnd: "/warranty/warrantyEnd" },
    },
    {
      key: "save",
      kind: "action",
      after: [{ step: "warranty", when: { result: "save" } }],
      action: {
        name: "records.setFields",
        params: {
          recordType: "acme.example.Asset",
          recordId: { $run: "subject" },
          values: { "custom.warrantyEnd": { $step: "warranty.values.warrantyEnd" } },
        },
      },
    },
  ],
};

/** A date for an asset's "Warranty end" field; Save gives the result `save`, with the date. */
export const warrantyPage: PageDeclaration = {
  id: "warranty",
  title: "Warranty",
  catalog: "^0.1.7",
  spec: {
    root: "page",
    elements: {
      page: {
        type: "Page",
        props: { title: "Warranty" },
        children: ["form", "save"],
      },
      form: {
        type: "InputForm",
        props: {
          inputs: [{ name: "warrantyEnd", label: "Warranty end", kind: "date", required: true }],
          state: { $bindState: "/warranty" },
        },
      },
      save: {
        type: "Button",
        props: { label: "Save", variant: "primary" },
        on: { press: { action: "result", params: { code: "save" } } },
      },
    },
  },
};
