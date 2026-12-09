import type { EventProcessDeclaration, PageDeclaration } from "@getbroccoli/sdk/processes";

import { PARKING_SPACE_TYPE } from "./parkingRecordType";

/** A space's new holder confirms it; a problem emails the person who assigned it. */
export const confirmSpaceProcess: EventProcessDeclaration = {
  key: "confirm-space",
  trigger: { kind: "on_event", event: "acme.parking.space_assigned" },
  subject: { recordType: PARKING_SPACE_TYPE },
  steps: [
    {
      key: "confirm",
      kind: "page",
      page: "confirm-space",
      assignee: { kind: "record_employee", field: "holder" },
      results: ["confirmed", "problem"],
    },
    {
      key: "email_assigner",
      kind: "action",
      after: [{ step: "confirm", when: { result: "problem" } }],
      action: {
        name: "notifications.notify",
        params: {
          recipient: { kind: "record_employee", field: "assignedBy" },
          emailTemplateKey: "acme.parking.space_problem",
        },
      },
    },
  ],
};

const RUN_SPACE = { recordType: PARKING_SPACE_TYPE, recordId: { $state: "/run/subject" } };

/** The holder's task: the space, with Confirm and Problem. */
export const confirmSpacePage: PageDeclaration = {
  id: "confirm-space",
  title: "Your parking space",
  catalog: "^0.1.7",
  spec: {
    root: "page",
    elements: {
      page: {
        type: "Page",
        props: { title: "Your parking space" },
        children: ["label", "confirm", "problem"],
      },
      label: { type: "Field", props: { ...RUN_SPACE, field: "label" } },
      confirm: {
        type: "Button",
        props: { label: "Confirm" },
        on: { press: { action: "result", params: { code: "confirmed" } } },
      },
      problem: {
        type: "Button",
        props: { label: "Report a problem", variant: "secondary" },
        on: { press: { action: "result", params: { code: "problem" } } },
      },
    },
  },
};
