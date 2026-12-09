import { permissionProfileService } from "@getbroccoli/api/testing";

import {
  ADMIN,
  EXAMPLE_FIELDS,
  EXAMPLE_NATIONAL_INSURANCE,
  expect,
  loadedExampleFields,
  test,
} from "#test/support";

test("lists the NI field as sensitive with its label in the catalog", async ({ orm }) => {
  const customFields = await loadedExampleFields(orm, [EXAMPLE_NATIONAL_INSURANCE]);

  const objects = await permissionProfileService(orm, { customFields }).readObjects(ADMIN);

  const fields = objects.find(({ object }) => object === "employee")!.fields;
  expect(fields).toContainEqual({ name: NI, label: "National Insurance number", sensitive: true });
  expect(fields).toContainEqual({ name: "jobTitle", label: null, sensitive: false });
});

test("lists an ordinary custom field with its label beside the built-in ones", async ({ orm }) => {
  const customFields = await loadedExampleFields(orm, EXAMPLE_FIELDS);

  const objects = await permissionProfileService(orm, { customFields }).readObjects(ADMIN);

  expect(objects.find(({ object }) => object === "employee")!.fields).toContainEqual({
    name: "example.badgeName",
    label: "Badge name",
    sensitive: false,
  });
});

test("saves HR's grants with their field limits exactly", async ({ orm }) => {
  const customFields = await loadedExampleFields(orm, [EXAMPLE_NATIONAL_INSURANCE]);
  const service = permissionProfileService(orm, { customFields });

  const { key } = await service.createProfile(ADMIN, { label: "HR", grants: HR_GRANTS });

  const profile = (await service.readProfiles(ADMIN)).find((one) => one.key === key)!;
  expect(profile.grants).toEqual(
    HR_GRANTS.map((grant) => ({ ...grant, key: expect.stringMatching(/^custom\./) as string })),
  );
});

test("refuses a field that is not sensitive in sensitiveFields", async ({ orm }) => {
  const customFields = await loadedExampleFields(orm, [EXAMPLE_NATIONAL_INSURANCE]);
  const service = permissionProfileService(orm, { customFields });

  await expect(
    service.createProfile(ADMIN, {
      label: "HR",
      grants: [
        {
          object: "employee",
          actions: ["read"],
          scope: "all",
          sensitiveFields: ["example.salary"],
        },
      ],
    }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "grants.0.sensitiveFields", code: "invalid" }],
  });

  expect((await service.readProfiles(ADMIN)).map(({ label }) => label)).not.toContain("HR");
});

const NI = EXAMPLE_NATIONAL_INSURANCE.id;

/** HR's All reports row: View and Edit, Edit on Job title and Location, NI viewed and edited. */
const HR_GRANTS = [
  { object: "employee", actions: ["read"], scope: "all_reports", sensitiveFields: [NI] },
  {
    object: "employee",
    actions: ["read", "update"],
    scope: "all_reports",
    fields: ["jobTitle", "locationId"],
    sensitiveFields: [NI],
  },
];
