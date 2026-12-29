import { describe, expect, it } from "vitest";

import type { EmployeeDirectory } from "./employeeDirectory";
import { PERMISSION_PROFILES, type Grant } from "./permissions";
import { PrincipalSecurityContext } from "./principalSecurityContext";
import type { RecordValue, SignedInUser } from "./securityContext";

describe("an unregistered value", () => {
  it("reaches nothing through plain or narrowed grants", async () => {
    const ctx = withGrants([PLAIN_READ, narrowed("read", { category: ["mystery"] })]);

    expect(await ctx.recordValueScope("document", "read", UNREGISTERED)).toBe("none");
  });

  it("reaches every record for the owner", async () => {
    expect(await owner().recordValueScope("document", "read", UNREGISTERED)).toBe("all");
  });

  it("reaches every record for system", async () => {
    const ctx = PrincipalSecurityContext.system();

    expect(await ctx.recordValueScope("document", "read", UNREGISTERED)).toBe("all");
  });

  it("reaches nothing for an owner acting as an employee", async () => {
    const ctx = withGrants([narrowed("read", { category: ["mystery"] })], OWNER_USER);

    expect(await ctx.recordValueScope("document", "read", UNREGISTERED)).toBe("none");
  });
});

describe("writing a record value", () => {
  it("a narrowed update grant reaches the value it names", async () => {
    const ctx = withGrants([narrowed("update", { category: ["fit_notes"] })]);

    expect(await ctx.recordValueScope("document", "update", FIT_NOTES)).toEqual([employeeId]);
  });

  it("a narrowed update grant changes a field it lists on its value", async () => {
    const ctx = withGrants([narrowed("update", { category: ["fit_notes"] })]);

    await expect(
      ctx.requireWrite("document", [employeeId], ["title"], { record: FIT_NOTES }),
    ).resolves.toBeUndefined();
  });

  it("a narrowed update grant refuses a field it does not list", async () => {
    const ctx = withGrants([narrowed("update", { category: ["fit_notes"] })]);

    await expect(
      ctx.requireWrite("document", [employeeId], ["notes"], { record: FIT_NOTES }),
    ).rejects.toMatchObject({
      code: "FORBIDDEN",
      fieldErrors: [{ field: "notes", code: "not_allowed" }],
    });
  });

  it("a plain update grant changes an ordinary value", async () => {
    const ctx = withGrants([PLAIN_WRITE]);

    await expect(
      ctx.requireWrite("document", [employeeId], ["title"], { record: CONTRACT }),
    ).resolves.toBeUndefined();
  });

  it.each(unreachableByPlainGrants())(
    "a plain update grant cannot change %s value",
    async (_, record: RecordValue) => {
      const ctx = withGrants([PLAIN_WRITE]);

      await expect(
        ctx.requireWrite("document", [employeeId], ["title"], { record }),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
    },
  );

  it("a plain delete grant cannot delete a sensitive value", async () => {
    const ctx = withGrants([PLAIN_WRITE]);

    await expect(
      ctx.requireInScope("document", "delete", employeeId, FIT_NOTES),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("a narrowed delete grant deletes the value it names", async () => {
    const ctx = withGrants([narrowed("delete", { category: ["fit_notes"] })]);

    await expect(
      ctx.requireInScope("document", "delete", employeeId, FIT_NOTES),
    ).resolves.toBeUndefined();
  });

  it("a sensitive field's scope with a record value counts only grants reaching that value", async () => {
    const ctx = withGrants([{ ...PLAIN_WRITE, sensitiveFields: ["salary"] }]);

    expect(await ctx.sensitiveFieldScope("document", "update", "salary", CONTRACT)).toBe("all");
    expect(await ctx.sensitiveFieldScope("document", "update", "salary", FIT_NOTES)).toBe("none");
  });

  it.each(unreachableByPlainGrants())(
    "the owner changes and deletes %s value",
    async (_, record: RecordValue) => {
      const ctx = owner();

      await expect(
        ctx.requireWrite("document", [employeeId], ["title"], { record }),
      ).resolves.toBeUndefined();
      await expect(
        ctx.requireInScope("document", "delete", employeeId, record),
      ).resolves.toBeUndefined();
    },
  );

  it.each(unreachableByPlainGrants())(
    "system changes and deletes %s value",
    async (_, record: RecordValue) => {
      const ctx = PrincipalSecurityContext.system();

      await expect(
        ctx.requireWrite("document", [employeeId], ["title"], { record }),
      ).resolves.toBeUndefined();
      await expect(
        ctx.requireInScope("document", "delete", employeeId, record),
      ).resolves.toBeUndefined();
    },
  );

  it("an owner acting as an employee changes a sensitive value only through that employee's grants", async () => {
    const ctx = withGrants([PLAIN_WRITE], OWNER_USER);

    await expect(
      ctx.requireWrite("document", [employeeId], ["title"], { record: FIT_NOTES }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});

describe("record access by value", () => {
  it("answers each value of the same subject from the grants reaching it", async () => {
    const ctx = withGrants([
      PLAIN_WRITE,
      narrowed("update", { category: ["fit_notes"] }),
      narrowed("delete", { category: ["fit_notes"] }),
    ]);

    const sensitive = await ctx.recordAccess("document", [employeeId], FIT_NOTES);
    const ordinary = await ctx.recordAccess("document", [employeeId], CONTRACT);

    expect(sensitive.get(employeeId)).toEqual({
      canUpdate: true,
      canDelete: true,
      writableFields: ["title"],
    });
    expect(ordinary.get(employeeId)).toEqual({
      canUpdate: true,
      canDelete: true,
      writableFields: "*",
    });
  });

  it.each(unreachableByPlainGrants())(
    "plain grants give no access to %s value",
    async (_, record: RecordValue) => {
      const ctx = withGrants([PLAIN_WRITE]);

      const access = await ctx.recordAccess("document", [employeeId], record);

      expect(access.get(employeeId)).toEqual({
        canUpdate: false,
        canDelete: false,
        writableFields: [],
      });
    },
  );
});

describe("hasGrant", () => {
  it("counts a grant narrowed by onlyRecords", () => {
    const ctx = withGrants([narrowed("read", { category: ["fit_notes"] })]);

    expect(ctx.hasGrant("document", "read")).toBe(true);
  });

  it("ignores a grant whose stored onlyRecords is malformed", () => {
    const ctx = withGrants([narrowed("read", { category: ["fit_notes"], status: ["open"] })]);

    expect(ctx.hasGrant("document", "read")).toBe(false);
  });

  it("holds no self grant narrowed by onlyRecords while acting", () => {
    const grants = [narrowed("read", { category: ["fit_notes"] })];

    expect(withGrants(grants).hasGrant("document", "read")).toBe(true);
    expect(withGrants(grants, OWNER_USER).hasGrant("document", "read")).toBe(false);
  });

  it("is true for system", () => {
    expect(PrincipalSecurityContext.system().hasGrant("document", "read")).toBe(true);
  });
});

const employeeId = "employee-1";
const CONTRACT: RecordValue = { property: "category", value: "contract", sensitive: false };
const FIT_NOTES: RecordValue = { property: "category", value: "fit_notes", sensitive: true };
const UNREGISTERED: RecordValue = {
  property: "category",
  value: "mystery",
  sensitive: true,
  unregistered: true,
};
const PLAIN_READ: Grant = {
  key: "custom.read",
  object: "document",
  actions: ["read"],
  scope: "all",
};
const PLAIN_WRITE: Grant = {
  key: "custom.write",
  object: "document",
  actions: ["update", "delete"],
  scope: "all",
  fields: "*",
};
const OWNER_USER: SignedInUser = {
  userId: "user-9",
  email: "owner@example.com",
  isOwner: true,
  permissionProfiles: ["EMPLOYEE", "OWNER"],
  employeeId: "employee-9",
};
const directory: EmployeeDirectory = {
  employeeIdOfUser: () => Promise.resolve(employeeId),
  managersAbove: () => Promise.resolve(new Map()),
  reportsBelow: () => Promise.resolve([]),
  ownersEmployeeId: () => Promise.resolve(null),
  usersOfEmployees: () => Promise.resolve(new Map()),
};

/** A `self` grant for one action, narrowed by `onlyRecords`, which may change only `title`. */
function narrowed(action: Grant["actions"][number], onlyRecords: Grant["onlyRecords"]): Grant {
  return {
    key: `custom.${action}.narrowed`,
    object: "document",
    actions: [action],
    scope: "self",
    fields: ["title"],
    onlyRecords,
  };
}

/** An employee holding only `grants`; with `actor`, that signed-in user acting as them. */
function withGrants(grants: Grant[], actor?: SignedInUser) {
  return PrincipalSecurityContext.user(
    {
      userId: "user-1",
      email: "employee@example.com",
      isOwner: false,
      permissionProfiles: ["custom.role"],
      employeeId,
    },
    directory,
    {
      profiles: {
        ...PERMISSION_PROFILES,
        "custom.role": { builtIn: false, grants, operations: [] },
      },
      actor,
    },
  );
}

/** The owner, not acting as anyone. */
function owner() {
  return PrincipalSecurityContext.user({ ...OWNER_USER, employeeId }, directory);
}

/** Values no grant without `onlyRecords` reaches, by what they are. */
function unreachableByPlainGrants(): [string, RecordValue][] {
  return [
    ["a sensitive", { property: "category", value: "fit_notes", sensitive: true }],
    ["an unregistered", { property: "category", value: "", sensitive: true, unregistered: true }],
  ];
}
