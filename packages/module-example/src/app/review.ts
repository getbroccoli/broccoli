import { z } from "zod";
import type {
  EventProcessDeclaration,
  PageDeclaration,
  TriggeringEventRegistration,
} from "@getbroccoli/sdk/processes";

const ITEM_STATUS_OPTIONS = [
  { value: "planned", label: "Planned" },
  { value: "active", label: "Active" },
  { value: "done", label: "Done" },
];

/** Connects an item update to the record it changed. */
export const itemUpdated: TriggeringEventRegistration = {
  label: "An example item changes",
  fields: [
    { name: "oldStatus", label: "Old status", options: ITEM_STATUS_OPTIONS },
    { name: "newStatus", label: "New status", options: ITEM_STATUS_OPTIONS },
  ],
  recordType: "acme.example.Item",
  recordIds: (payload) => [z.object({ itemId: z.string() }).parse(payload).itemId],
  payloadFor: (payload) => payload,
};

export const reviewProcess: EventProcessDeclaration = {
  key: "review-item",
  trigger: {
    kind: "on_event",
    event: "acme.example.item_updated",
    when: { field: "fields", in: ["assignee"] },
    layout: "full_screen",
  },
  subject: { recordType: "acme.example.Item" },
  steps: [
    {
      key: "review",
      kind: "page",
      page: "review",
      assignee: { kind: "record_employee", field: "assignee" },
      results: ["finished", "problem"],
    },
    {
      key: "finish",
      kind: "action",
      after: [{ step: "review", when: { result: "finished" } }],
      action: {
        name: "acme.example.setItemStatus",
        params: { itemId: { $run: "subject" }, status: "done" },
      },
    },
    {
      key: "email_coordinator",
      kind: "action",
      after: [{ step: "review", when: { result: "problem" } }],
      action: {
        name: "notifications.notify",
        params: {
          recipient: { kind: "record_employee", field: "coordinator" },
          emailTemplateKey: "acme.example.item_problem",
        },
      },
    },
  ],
};

const RUN_ITEM = { recordType: "acme.example.Item", recordId: { $state: "/run/subject" } };

/** The assignee's item: what and when, with Finished and Problem. */
export const reviewPage: PageDeclaration = {
  id: "review",
  title: "Review item",
  catalog: "^0.1.2",
  spec: {
    root: "page",
    elements: {
      page: {
        type: "Page",
        props: { title: "Review item" },
        children: ["reference", "status", "details", "finished", "problem"],
      },
      reference: { type: "Field", props: { ...RUN_ITEM, field: "reference" } },
      status: { type: "Status", props: { ...RUN_ITEM, field: "status" } },
      details: { type: "RecordDetail", props: { ...RUN_ITEM, fields: ["asset", "date"] } },
      finished: {
        type: "Button",
        props: { label: "Finished" },
        on: { press: { action: "result", params: { code: "finished" } } },
      },
      problem: {
        type: "Button",
        props: { label: "Problem", variant: "secondary" },
        on: { press: { action: "result", params: { code: "problem" } } },
      },
    },
  },
};
