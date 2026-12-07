import { ADMIN, expect, permissionProfileService, test } from "#test/support";

test("creates a custom profile with its grants and gives them keys", async ({ orm }) => {
  const grant = { object: "employee", actions: ["update"], scope: "direct_reports", fields: "*" };
  const input = { label: "HR", grants: [grant] };

  const profile = await permissionProfileService(orm).createProfile(ADMIN, input);

  expect(profile.grants).toEqual([{ ...grant, key: expect.stringMatching(/^custom\./) as string }]);
});

test("an invalid grant leaves no profile behind", async ({ orm }) => {
  const service = permissionProfileService(orm);
  const input = {
    label: "HR",
    grants: [{ object: "nope", actions: ["read"], scope: "all" }],
  };

  await expect.soft(service.createProfile(ADMIN, input)).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "grants.0.object", code: "invalid" }],
  });
  expect((await service.readProfiles(ADMIN)).map(({ key }) => key)).toEqual([
    "EMPLOYEE",
    "ADMIN",
    "OWNER",
  ]);
});
