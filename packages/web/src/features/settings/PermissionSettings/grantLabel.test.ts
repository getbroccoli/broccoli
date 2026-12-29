import { expect, it } from "vitest";

import { type LabelObject, otherGrantLabel, restrictedGrantLabel } from "./grantLabel";
import type { ProfileGrant } from "./profileGrid";

it("labels a restricted grant by its action, scope and named values", () => {
  const grant = restricted(["read"], "all_reports", { category: ["certificates"] });

  expect(restrictedGrantLabel(grant, OBJECTS)).toBe("View · All reports · Certificates only");
});

it("labels a restricted grant with several actions and values", () => {
  const grant = restricted(["read", "delete"], "all", {
    category: ["certificates", "performance_review"],
  });

  expect(restrictedGrantLabel(grant, OBJECTS)).toBe(
    "View, Delete · Everyone · Certificates, Performance review only",
  );
});

it("keeps an unknown restriction value raw", () => {
  const grant = restricted(["read"], "all", { category: ["legacy_category"] });

  expect(restrictedGrantLabel(grant, OBJECTS)).toBe("View · Everyone · legacy_category only");
});

it("uses raw restriction values for an object without a property or not in the catalog", () => {
  const withoutProperty = restricted(["read"], "self", { category: ["certificates"] }, "employee");
  const unknownObject = restricted(["read"], "all", { category: ["secret"] }, "unlisted");

  expect(restrictedGrantLabel(withoutProperty, OBJECTS)).toBe("View · Self · certificates only");
  expect(restrictedGrantLabel(unknownObject, OBJECTS)).toBe("View · Everyone · secret only");
});

it("labels an other grant by its actions and scope", () => {
  const grant: ProfileGrant = {
    object: "time_off",
    actions: ["read", "delete"],
    scope: "all_reports",
  };

  expect(otherGrantLabel(grant)).toBe("View, Delete · All reports");
});

it("labels an other grant with an unknown scope by its raw stored value", () => {
  const grant = otherGrant(["read"], "workflow");

  expect(otherGrantLabel(grant)).toBe("View · workflow");
});

it("keeps an unknown action raw in an other grant's label", () => {
  const grant = otherGrant(["read", "administer"], "all");

  expect(otherGrantLabel(grant)).toBe("View, administer · Everyone");
});

it("labels an other grant with no actions by its scope only", () => {
  const grant = otherGrant([], "all");

  expect(otherGrantLabel(grant)).toBe("Everyone");
});

it.for([{}, { category: [] }, { category: "x" }, []] as unknown[])(
  "marks a malformed restriction (%s) as unknown",
  (onlyRecords) => {
    const grant = restricted(["read"], "all", onlyRecords);

    expect(otherGrantLabel(grant)).toBe("View · Everyone · Unknown record restriction");
  },
);

function restricted(
  actions: readonly ProfileGrant["actions"][number][],
  scope: ProfileGrant["scope"],
  onlyRecords: unknown,
  object = "document",
): ProfileGrant {
  return {
    object,
    actions,
    scope,
    onlyRecords,
  };
}

function otherGrant(actions: readonly string[], scope: string): ProfileGrant {
  return { object: "time_off", actions, scope } as unknown as ProfileGrant;
}

const OBJECTS: readonly LabelObject[] = [
  {
    object: "document",
    property: {
      name: "category",
      values: [
        { value: "certificates", label: "Certificates", sensitive: true },
        { value: "performance_review", label: "Performance review", sensitive: true },
        { value: "contract", label: "Contract", sensitive: false },
      ],
    },
  },
  { object: "employee", property: null },
];
