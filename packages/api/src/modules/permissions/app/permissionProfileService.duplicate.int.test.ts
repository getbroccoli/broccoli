import { ApplicationError } from "@getbroccoli/sdk";

import {
  actingAs,
  ADMIN,
  assembleProfiles,
  expect,
  permissionProfileService,
  signedIn,
  test,
} from "#test/support";

test("duplicates a custom profile as an independent snapshot of its record grants", async ({
  orm,
  seed,
}) => {
  const { key } = await seed.permissionProfile({
    grants: [
      {
        object: "employee",
        actions: ["update"],
        scope: "direct_reports",
        fields: ["jobTitle"],
        sensitiveFields: ["example.salary"],
      },
      { object: "retired.thing", actions: ["read"], scope: "all" },
    ],
  });
  const ana = await seed.user({ email: "ana@example.com", permissionProfiles: [key] });
  await seed.employee({ userId: ana.id });
  const service = permissionProfileService(orm);
  const source = (await service.readProfiles(ADMIN)).find((profile) => profile.key === key)!;

  const copy = await service.duplicateProfile(ADMIN, { key });

  expect(copy).toMatchObject({
    key: expect.stringMatching(/^custom\.[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/) as string,
    label: "HR copy",
    builtIn: false,
    active: true,
    peopleCount: 0,
    operations: [],
  });
  expect(copy.key).not.toBe(key);
  expect(copy.grants).toEqual(
    source.grants.map((grant) => ({ ...grant, key: expect.any(String) as string })),
  );
  const sourceGrantKeys = source.grants.map((grant) => grant.key);
  for (const grant of copy.grants) {
    expect(sourceGrantKeys).not.toContain(grant.key);
  }
  expect((await service.readProfiles(ADMIN)).find((profile) => profile.key === key)).toEqual(
    source,
  );

  await service.saveProfile(ADMIN, { key, updatedAt: source.updatedAt, label: "HR", grants: [] });

  expect((await service.readProfiles(ADMIN)).find(({ key }) => key === copy.key)).toEqual(copy);
});

test.for(["ADMIN", "OWNER", "example.DISPATCHER"] as const)(
  "copies %s record grants into a profile with no operations",
  async (key, { orm }) => {
    const object = "example.job";
    const grant = { key: "example.read_jobs", object, actions: ["read"], scope: "all" };
    const profiles = assembleProfiles(
      [
        {
          id: "example",
          objects: [object],
          permissions: {
            profiles: [
              {
                key: "example.DISPATCHER",
                label: "Dispatcher",
                description: "Plans jobs.",
                grants: [grant],
              },
            ],
          },
        },
      ],
      [],
    );
    const service = permissionProfileService(orm, { profiles });
    const source = (await service.readProfiles(ADMIN)).find((profile) => profile.key === key)!;

    const copy = await service.duplicateProfile(ADMIN, { key });

    expect(copy).toMatchObject({
      label: `${source.label} copy`,
      builtIn: false,
      active: true,
      peopleCount: 0,
      operations: [],
    });
    expect(copy.grants).toEqual(
      source.grants
        .filter(({ object }) => object !== "bank_account")
        .map((grant) => ({ ...grant, key: expect.any(String) as string })),
    );
  },
);

test.for(["ADMIN", "EMPLOYEE", "example.FINANCE"] as const)(
  "copies no bank_account grant from %s",
  async (key, { orm }) => {
    const profiles = assembleProfiles([FINANCE_MODULE], []);
    const service = permissionProfileService(orm, { profiles });

    const copy = await service.duplicateProfile(ADMIN, { key });

    expect(copy.grants.filter(({ object }) => object === "bank_account")).toEqual([]);
  },
);

test("takes the first available copy suffix ignoring case", async ({ orm, seed }) => {
  const { key } = await seed.permissionProfile();
  await seed.permissionProfile({ label: "hr COPY" });
  await seed.permissionProfile({ label: "HR copy 2" });

  const copy = await permissionProfileService(orm).duplicateProfile(ADMIN, { key });

  expect(copy.label).toBe("HR copy 3");
});

test("returns distinct labels or a conflict when concurrent duplicates claim copy names", async ({
  orm,
  seed,
  transact,
}) => {
  const { key } = await seed.permissionProfile();
  const competing = permissionProfileService(orm);
  const labels: string[] = [];
  const racing = permissionProfileService(orm, {
    async transact(work, options) {
      // Let another request claim the selected label before this attempt writes it.
      if (labels.length < 3) {
        const copy = await competing.duplicateProfile(ADMIN, { key });
        labels.push(copy.label);
      }
      return transact(work, options);
    },
  });

  const [copy] = await Promise.allSettled([racing.duplicateProfile(ADMIN, { key })]);

  if (copy.status === "fulfilled") {
    labels.push(copy.value.label);
  } else {
    expect(copy.reason).toBeInstanceOf(ApplicationError);
    expect(copy.reason).toMatchObject({ code: "CONFLICT" });
  }
  expect(new Set(labels).size).toBe(labels.length);
});

test(
  "finishes duplicating when Postgres treats the copy label as taken",
  { timeout: 5000 },
  async ({ orm, seed, transact }) => {
    const { key } = await seed.permissionProfile({ label: "Hiring" });
    await seed.permissionProfile({ label: "Hİring copy" });
    let attempts = 0;
    const service = permissionProfileService(orm, {
      transact(work) {
        attempts += 1;
        expect(
          attempts,
          "the duplicate should finish within three insert attempts",
        ).toBeLessThanOrEqual(3);
        return transact(work);
      },
    });

    const copy = await service.duplicateProfile(ADMIN, { key }).catch((error: unknown) => {
      if (!(error instanceof ApplicationError)) throw error;
      expect(["CONFLICT", "INVALID_INPUT"]).toContain(error.code);
      return null;
    });

    if (copy) expect(copy.label).toBe("Hiring copy 2");
  },
);

test("refuses duplicating an unknown profile", async ({ orm }) => {
  await expect(
    permissionProfileService(orm).duplicateProfile(ADMIN, {
      key: "custom.00000000-0000-4000-8000-000000000000",
    }),
  ).rejects.toMatchObject({ code: "NOT_FOUND" });
});

test.for(["without MANAGE_PERMISSIONS", "acting as an admin"] as const)(
  "refuses duplicating a profile for someone %s",
  async (caller, { orm, seed }) => {
    const { key } = await seed.permissionProfile();
    const { id: employeeId } = await seed.employee();
    const ctx =
      caller === "without MANAGE_PERMISSIONS"
        ? signedIn(orm, { employeeId, profiles: ["EMPLOYEE"] })
        : actingAs(orm, { actor: ADMIN, employeeId, profiles: ["ADMIN"] });
    const service = permissionProfileService(orm);
    const before = await service.readProfiles(ADMIN);

    await expect(service.duplicateProfile(ctx, { key })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });

    expect(await service.readProfiles(ADMIN)).toEqual(before);
  },
);

const FINANCE_MODULE = {
  id: "example",
  permissions: {
    profiles: [
      {
        key: "example.FINANCE",
        label: "Finance",
        description: "Reads everyone's bank details.",
        grants: [],
        coreGrants: [
          {
            key: "example.bank_account.read.all",
            object: "bank_account",
            actions: ["read"],
            scope: "all",
          },
        ],
      },
    ],
  },
};
