import type { RecordPort } from "@getbroccoli/sdk/records";
import type { PermissionObject } from "@getbroccoli/sdk/security";
import { expect, it } from "vitest";

import { createLogger, EXAMPLE_REGISTRATION } from "#test/support";

import type { GrantableField } from "../core/security";
import { moduleProfiles } from "./moduleProfiles";

it("accepts a profile naming its own port field and custom field on the same object", () => {
  const fields = ["points", "acme.fleet.notes"];

  expect(fleetProfiles(fields).profiles["acme.fleet.DISPATCHER"]?.grants).toEqual([
    { ...updateJobs, fields },
  ]);
});

it.each(["unknown", "acme.other.notes"])("refuses the unowned named field %s", (field) => {
  expect(() => fleetProfiles([field])).toThrow(`names field ${field}`);
});

const updateJobs = {
  key: "acme.fleet.job.update",
  object: "acme.fleet.job" as PermissionObject,
  actions: ["update"],
  scope: "all",
} as const;
const port: RecordPort = {
  label: "Job",
  labelPlural: "Jobs",
  title: "title",
  fields: [
    { name: "title", label: "Title", kind: "text" },
    { name: "points", label: "Points", kind: "number" },
  ],
  list: () => Promise.resolve({ edges: [], pageInfo: { hasNextPage: false, endCursor: null } }),
  read: () => Promise.resolve(new Map()),
};
const customFields: GrantableField[] = [
  { id: "acme.fleet.notes", module: "acme.fleet", object: updateJobs.object, sensitive: false },
  { id: "acme.other.notes", module: "acme.other", object: updateJobs.object, sensitive: false },
];

function fleetProfiles(fields: string[]) {
  return moduleProfiles(
    new Map([
      [
        "acme.fleet",
        {
          name: "Fleet",
          recordTypes: {
            example: {
              graphqlType: EXAMPLE_REGISTRATION.graphqlType,
              canonicalId: (id) => EXAMPLE_REGISTRATION.canonicalId(id),
              loadRecords: (ids) => EXAMPLE_REGISTRATION.loadRecords(ids),
              subjectsOf: () => Promise.resolve(new Map()),
              permissions: { object: updateJobs.object, editableFields: ["title"] },
              port,
            },
          },
          permissions: {
            profiles: [
              {
                key: "acme.fleet.DISPATCHER",
                label: "Dispatcher",
                description: "Plans jobs.",
                grants: [{ ...updateJobs, fields }],
              },
            ],
          },
        },
      ],
    ]),
    customFields,
    createLogger("silent"),
  );
}
