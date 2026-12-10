import { expect, it } from "vitest";
import type { NotificationEmailTemplate } from "@getbroccoli/sdk/notifications";
import type { EventProcessDeclaration } from "@getbroccoli/sdk/processes";
import type { RecordTypeRegistration } from "@getbroccoli/sdk/records";

import { checkModuleEmailTemplates, checkModuleNotifySteps } from "./index";

const job = "acme.fleet.Job";
const truck = "acme.garage.Truck";
const jobLate = "acme.fleet.job_late";
const truckLate = "acme.garage.truck_late";

it("accepts a module's own template on its own record type, named literally by its notify step", () => {
  const modules = [fleet(), garage];

  expect(() => checkModuleEmailTemplates(modules)).not.toThrow();
  expect(() => checkModuleNotifySteps(modules, registered)).not.toThrow();
});

it.for(["other.item_problem", "item_problem"])(
  "refuses a template key %s outside the module's namespace",
  (key) => {
    expect(() =>
      checkModuleEmailTemplates([fleet({ templates: { [key]: template(job) } })]),
    ).toThrow(new RegExp(`acme\\.fleet.*${key}`));
  },
);

it.for([truck, "employee"])("refuses a template about the record type %s", (recordType) => {
  expect(() =>
    checkModuleEmailTemplates([fleet({ templates: { [jobLate]: template(recordType) } }), garage]),
  ).toThrow(/acme\.fleet.*acme\.fleet\.job_late/);
});

it("reports every refused template", () => {
  const templates = { "other.item_problem": template(job), [jobLate]: template(truck) };

  expect(() => checkModuleEmailTemplates([fleet({ templates }), garage])).toThrow(
    new Error(
      "Module acme.fleet: notification email template other.item_problem must be named acme.fleet.<name>, starting with its module id.\n" +
        "Module acme.fleet: notification email template acme.fleet.job_late must be about one of its record types, not acme.garage.Truck.",
    ),
  );
});

it.for([
  { behaviour: "a core template", key: "tasks.task_assigned" },
  { behaviour: "another module's registered template", key: truckLate },
  { behaviour: "a key picked at run time", key: { $step: "review", path: "/result" } },
])("refuses a notify step naming $behaviour", ({ key }) => {
  expect(() =>
    checkModuleNotifySteps([fleet({ process: lateJob(key) }), garage], registered),
  ).toThrow(/acme\.fleet.*late-job.*email_owner/);
});

it("refuses a notify step naming the module's own template on a process of another record type", () => {
  const modules = [fleet({ process: lateJob(jobLate, "acme.fleet.Driver") }), garage];

  expect(() => checkModuleNotifySteps(modules, registered)).toThrow(
    /acme\.fleet.*late-job.*email_owner/,
  );
});

const registration: RecordTypeRegistration = {
  graphqlType: "Example",
  canonicalId: (recordId) => recordId,
  loadRecords: () => Promise.resolve(new Map()),
  readableIds: () => Promise.resolve(new Set()),
};

const registered = Object.fromEntries(
  ["tasks.task_assigned", jobLate, truckLate].map((key) => [
    key,
    {
      template: {
        name: key,
        render: () => ({ subject: "Subject", blocks: [], footer: "" }),
      },
      readValues: () => Promise.resolve(null),
    },
  ]),
);

const garage = {
  id: "acme.garage",
  dependsOn: [],
  recordTypes: { [truck]: registration },
  emailTemplates: { [truckLate]: template(truck) },
};

function template(recordType: string): NotificationEmailTemplate<object> {
  return {
    recordType,
    readValues: () => Promise.resolve(null),
    render: () => ({ subject: "Late", blocks: [], action: null, reason: "you drive it" }),
  };
}

function lateJob(emailTemplateKey: unknown, recordType = job): EventProcessDeclaration {
  return {
    key: "late-job",
    trigger: { kind: "on_event", event: "acme.fleet.job_updated" },
    subject: { recordType },
    steps: [
      {
        key: "email_owner",
        kind: "action",
        action: {
          name: "notifications.notify",
          params: { recipient: { kind: "record_employee", field: "owner" }, emailTemplateKey },
        },
      },
    ],
  };
}

function fleet({
  templates = { [jobLate]: template(job) },
  process = lateJob(jobLate),
}: {
  templates?: Record<string, NotificationEmailTemplate<object>>;
  process?: EventProcessDeclaration;
} = {}) {
  return {
    id: "acme.fleet",
    dependsOn: ["acme.garage"],
    recordTypes: { [job]: registration, "acme.fleet.Driver": registration },
    emailTemplates: templates,
    processes: [process],
  };
}
