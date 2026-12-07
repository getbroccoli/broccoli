import { ADMIN, expect, permissionProfileService, test } from "#test/support";

const taken = {
  status: "rejected",
  reason: {
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "label", code: "taken" }],
  },
} as const;

test("refuses the second of two creates of the same label made at once", async ({ orm }) => {
  const service = permissionProfileService(orm);

  for (let i = 0; i < 20; i++) {
    const label = `HR${i}`;
    const results = await Promise.allSettled([
      service.createProfile(ADMIN, { label }),
      service.createProfile(ADMIN, { label }),
    ]);

    expect(results.filter(({ status }) => status === "fulfilled")).toHaveLength(1);
    expect(results.find(({ status }) => status === "rejected")).toMatchObject(taken);
  }

  const labels = (await service.readProfiles(ADMIN)).map(({ label }) => label.toLowerCase());
  for (let i = 0; i < 20; i++) {
    expect(labels.filter((label) => label === `hr${i}`)).toHaveLength(1);
  }
});

test("refuses the second of two saves renaming different profiles to the same label made at once", async ({
  orm,
}) => {
  const service = permissionProfileService(orm);

  for (let i = 0; i < 20; i++) {
    const label = `HR${i}`;
    const first = await service.createProfile(ADMIN, { label: `${label} A` });
    const second = await service.createProfile(ADMIN, { label: `${label} B` });

    const results = await Promise.allSettled([
      service.saveProfile(ADMIN, {
        key: first.key,
        updatedAt: first.updatedAt,
        label,
        grants: [],
      }),
      service.saveProfile(ADMIN, {
        key: second.key,
        updatedAt: second.updatedAt,
        label,
        grants: [],
      }),
    ]);

    expect(results.filter(({ status }) => status === "fulfilled")).toHaveLength(1);
    expect(results.find(({ status }) => status === "rejected")).toMatchObject(taken);
  }

  const labels = (await service.readProfiles(ADMIN)).map(({ label }) => label.toLowerCase());
  for (let i = 0; i < 20; i++) {
    expect(labels.filter((label) => label === `hr${i}`)).toHaveLength(1);
  }
});
