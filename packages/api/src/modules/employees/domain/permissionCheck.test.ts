import { type Grant, PERMISSION_PROFILES } from "@getbroccoli/sdk/security";
import { expect, it } from "vitest";

import { explainPermission, type ProfileGrantOf } from "./permissionCheck";

type Question = Parameters<typeof explainPermission>[0];

const NI = "example.nationalInsuranceNumber";

const EMPLOYEE_GRANTS = PERMISSION_PROFILES.EMPLOYEE.grants;
const DELETE_OWN_TIME_OFF = EMPLOYEE_GRANTS.find(({ key }) => key === "time_off.delete.self")!;

/** HR's grant on Profiles in the design: direct reports, every field, and the NI number by name. */
const HR_PROFILES: Grant = {
  key: "custom.hr-profiles",
  object: "employee",
  actions: ["read", "update"],
  scope: "direct_reports",
  fields: "*",
  sensitiveFields: [NI],
};

/** Ana holds Employee, without its removed `time_off.delete.self`, and HR. */
const ANA_GRANTS: ProfileGrantOf[] = [
  ...grantsOf(
    "EMPLOYEE",
    EMPLOYEE_GRANTS.filter((grant) => grant !== DELETE_OWN_TIME_OFF),
  ),
  ...grantsOf("custom.hr", [HR_PROFILES]),
];

const QUESTION: Question = {
  allowed: false,
  writeMode: null,
  action: "read",
  object: "employee",
  field: null,
  sensitive: false,
  heldGrants: [],
  removedGrants: [],
  reachingScopes: ["all"],
  fixedRule: null,
};

it("explains Ana editing Carl's job title by Employee's grant on all reports", () => {
  const explanation = explainPermission({
    ...QUESTION,
    allowed: true,
    action: "update",
    field: "jobTitle",
    heldGrants: ANA_GRANTS,
    reachingScopes: ["all_reports", "all"],
  });

  expect(explanation).toEqual({
    reason: "ALLOWED_BY_GRANT",
    profile: "EMPLOYEE",
    scopes: ["all_reports"],
    removedGrant: null,
  });
});

it("explains Ana not cancelling her own time off by Employee's removed built-in grant", () => {
  const explanation = explainPermission({
    ...QUESTION,
    action: "delete",
    object: "time_off",
    heldGrants: ANA_GRANTS,
    removedGrants: grantsOf("EMPLOYEE", [DELETE_OWN_TIME_OFF]),
    reachingScopes: ["self", "all"],
  });

  expect(explanation).toEqual({
    reason: "REFUSED_BUILT_IN_GRANT_REMOVED",
    profile: "EMPLOYEE",
    scopes: [],
    removedGrant: "time_off.delete.self",
  });
});

it("explains Ana not viewing Oliver's NI number by HR's grant reaching only direct reports", () => {
  const explanation = explainPermission({
    ...QUESTION,
    field: NI,
    sensitive: true,
    heldGrants: ANA_GRANTS,
    reachingScopes: ["managers", "all"],
  });

  expect(explanation).toEqual({
    reason: "REFUSED_OUT_OF_REACH",
    profile: null,
    scopes: ["direct_reports"],
    removedGrant: null,
  });
});

it("explains Oliver not deleting himself by the owner never being deleted", () => {
  const explanation = explainPermission({
    ...QUESTION,
    action: "delete",
    heldGrants: [
      ...grantsOf("EMPLOYEE", EMPLOYEE_GRANTS),
      ...grantsOf("OWNER", PERMISSION_PROFILES.OWNER.grants),
    ],
    reachingScopes: ["self", "all"],
    fixedRule: "REFUSED_OWNER_NEVER_DELETED",
  });

  expect(explanation).toEqual({
    reason: "REFUSED_OWNER_NEVER_DELETED",
    profile: null,
    scopes: [],
    removedGrant: null,
  });
});

it("explains adding one's own time off as a request needing approval", () => {
  const explanation = explainPermission({
    ...QUESTION,
    allowed: true,
    writeMode: "request",
    action: "create",
    object: "time_off",
    heldGrants: grantsOf("EMPLOYEE", EMPLOYEE_GRANTS),
    reachingScopes: ["self", "all"],
  });

  expect(explanation).toEqual({
    reason: "ALLOWED_AS_REQUEST_NEEDING_APPROVAL",
    profile: null,
    scopes: [],
    removedGrant: null,
  });
});

it("explains adding a record directly by the grant that reaches it", () => {
  const explanation = explainPermission({
    ...QUESTION,
    allowed: true,
    writeMode: "direct",
    action: "create",
    object: "time_off",
    heldGrants: grantsOf("ADMIN", PERMISSION_PROFILES.ADMIN.grants),
    reachingScopes: ["self", "all"],
  });

  expect(explanation).toMatchObject({ reason: "ALLOWED_BY_GRANT", profile: "ADMIN" });
});

it("explains acting as oneself by the fixed rule", () => {
  const explanation = explainPermission({
    ...QUESTION,
    action: "act_as",
    heldGrants: grantsOf("ADMIN", PERMISSION_PROFILES.ADMIN.grants),
    reachingScopes: ["self", "all"],
    fixedRule: "REFUSED_NEVER_ACTS_AS_THEMSELVES",
  });

  expect(explanation.reason).toBe("REFUSED_NEVER_ACTS_AS_THEMSELVES");
});

it("explains acting as a report holding a profile the person lacks by the fixed rule", () => {
  const explanation = explainPermission({
    ...QUESTION,
    action: "act_as",
    heldGrants: grantsOf("EMPLOYEE", EMPLOYEE_GRANTS),
    reachingScopes: ["direct_reports", "all_reports", "all"],
    fixedRule: "REFUSED_ACT_AS_NEEDS_THEIR_PROFILES",
  });

  expect(explanation.reason).toBe("REFUSED_ACT_AS_NEEDS_THEIR_PROFILES");
});

it("passes over a removed built-in grant that would not reach the subject", () => {
  const explanation = explainPermission({
    ...QUESTION,
    action: "delete",
    object: "time_off",
    heldGrants: ANA_GRANTS,
    removedGrants: grantsOf("EMPLOYEE", [DELETE_OWN_TIME_OFF]),
    reachingScopes: ["all_reports", "all"],
  });

  expect(explanation.reason).toBe("REFUSED_NO_GRANT");
});

it("lists the scopes of out-of-reach grants once each, in scope order", () => {
  const explanation = explainPermission({
    ...QUESTION,
    action: "delete",
    heldGrants: [
      ...grantsOf("custom.one", [deleteGrant("managers"), deleteGrant("self")]),
      ...grantsOf("custom.two", [deleteGrant("self")]),
    ],
    reachingScopes: ["direct_reports", "all_reports", "all"],
  });

  expect(explanation).toEqual({
    reason: "REFUSED_OUT_OF_REACH",
    profile: null,
    scopes: ["self", "managers"],
    removedGrant: null,
  });
});

it("refuses a sensitive field that no grant names, even on a grant reaching everyone", () => {
  const explanation = explainPermission({
    ...QUESTION,
    field: NI,
    sensitive: true,
    heldGrants: grantsOf("EMPLOYEE", EMPLOYEE_GRANTS),
    reachingScopes: ["direct_reports", "all_reports", "all"],
  });

  expect(explanation.reason).toBe("REFUSED_SENSITIVE_FIELD_NOT_NAMED");
});

it("refuses an action no held grant names as no grant", () => {
  const explanation = explainPermission({
    ...QUESTION,
    action: "delete",
    heldGrants: grantsOf("EMPLOYEE", EMPLOYEE_GRANTS),
    reachingScopes: ["all_reports", "all"],
  });

  expect(explanation.reason).toBe("REFUSED_NO_GRANT");
});

it("counts any View grant as naming an ordinary field", () => {
  const explanation = explainPermission({
    ...QUESTION,
    allowed: true,
    field: "jobTitle",
    heldGrants: grantsOf("EMPLOYEE", EMPLOYEE_GRANTS),
  });

  expect(explanation).toMatchObject({ reason: "ALLOWED_BY_GRANT", profile: "EMPLOYEE" });
});

it("does not count an Edit grant without a field list as naming a field", () => {
  const explanation = explainPermission({
    ...QUESTION,
    action: "update",
    field: "departmentId",
    heldGrants: grantsOf("custom.hr", [editGrant("self")]),
    reachingScopes: ["direct_reports", "all_reports", "all"],
  });

  expect(explanation.reason).toBe("REFUSED_NO_GRANT");
});

it("explains an Edit by the grant naming the field, not by one without a field list", () => {
  const explanation = explainPermission({
    ...QUESTION,
    allowed: true,
    action: "update",
    field: "jobTitle",
    heldGrants: [
      ...grantsOf("custom.hr", [editGrant("all")]),
      ...grantsOf("EMPLOYEE", EMPLOYEE_GRANTS),
    ],
    reachingScopes: ["all_reports", "all"],
  });

  expect(explanation).toMatchObject({ profile: "EMPLOYEE", scopes: ["all_reports"] });
});

it.for([
  ["self", "managerId"],
  ["managers", "email"],
] as const)("does not count a %s grant on every field as naming %s", ([scope, field]) => {
  const explanation = explainPermission({
    ...QUESTION,
    action: "update",
    field,
    heldGrants: grantsOf("custom.hr", [{ ...editGrant(scope), fields: "*" }]),
    reachingScopes: ["direct_reports", "all_reports", "all"],
  });

  expect(explanation.reason).toBe("REFUSED_NO_GRANT");
});

it("counts a grant on every field reaching everyone as naming managerId", () => {
  const explanation = explainPermission({
    ...QUESTION,
    allowed: true,
    action: "update",
    field: "managerId",
    heldGrants: grantsOf("custom.hr", [{ ...editGrant("all"), fields: "*" }]),
  });

  expect(explanation).toMatchObject({ profile: "custom.hr", scopes: ["all"] });
});

it("does not count an Edit grant whose field list leaves the field out", () => {
  const explanation = explainPermission({
    ...QUESTION,
    action: "update",
    field: "departmentId",
    heldGrants: grantsOf("custom.hr", [
      {
        key: "custom.edit",
        object: "employee",
        actions: ["update"],
        scope: "all",
        fields: ["jobTitle"],
      },
    ]),
  });

  expect(explanation.reason).toBe("REFUSED_NO_GRANT");
});

it("explains a verdict allowed without a naming grant as allowed by no profile", () => {
  const explanation = explainPermission({ ...QUESTION, allowed: true });

  expect(explanation).toEqual({
    reason: "ALLOWED_BY_GRANT",
    profile: null,
    scopes: [],
    removedGrant: null,
  });
});

it("explains a verdict refused despite a reaching grant as no grant", () => {
  const explanation = explainPermission({
    ...QUESTION,
    heldGrants: grantsOf("EMPLOYEE", EMPLOYEE_GRANTS),
  });

  expect(explanation).toEqual({
    reason: "REFUSED_NO_GRANT",
    profile: null,
    scopes: [],
    removedGrant: null,
  });
});

function grantsOf(profile: string, grants: readonly Grant[]): ProfileGrantOf[] {
  return grants.map((grant) => ({ profile, grant }));
}

function editGrant(scope: Grant["scope"]): Grant {
  return { key: `custom.edit.${scope}`, object: "employee", actions: ["update"], scope };
}

function deleteGrant(scope: Grant["scope"]): Grant {
  return { key: `custom.delete.${scope}`, object: "employee", actions: ["delete"], scope };
}
