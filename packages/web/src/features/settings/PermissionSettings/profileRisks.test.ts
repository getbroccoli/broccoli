import { expect, it } from "vitest";

import { deactivationRisk, profileRisks, riskLabel } from "./profileRisks";

it("giving HR Act as on Everyone lists one Act as risk named Act as everyone, with why", () => {
  const loaded = { grants: [grant(["read"], "all")], operations: [] };
  const draft = { grants: [grant(["read", "act_as"], "all")], operations: [] };

  const risks = profileRisks(loaded, draft);

  expect(risks).toEqual([{ kind: "ACT_AS", object: "employee", scope: "all" }]);
  expect(riskLabel(risks[0]!, OBJECTS)).toEqual({
    name: "Act as everyone",
    why: "use Broccoli as any person who holds no profile they lack.",
  });
});

it("widening Act as from All reports to Everyone is a risk", () => {
  const loaded = { grants: [grant(["act_as"], "all_reports")], operations: [] };
  const draft = { grants: [grant(["act_as"], "all")], operations: [] };

  expect(profileRisks(loaded, draft)).toEqual([
    { kind: "ACT_AS", object: "employee", scope: "all" },
  ]);
});

it("Act as on All reports is a risk", () => {
  const draft = { grants: [grant(["act_as"], "all_reports")], operations: [] };

  expect(profileRisks(NEW_PROFILE, draft)).toEqual([
    { kind: "ACT_AS", object: "employee", scope: "all_reports" },
  ]);
});

it("names Act as on All reports by its grant line, without why", () => {
  const risk = { kind: "ACT_AS" as const, object: "employee", scope: "all_reports" as const };

  expect(riskLabel(risk, OBJECTS)).toEqual({
    name: "Profiles: Act as · All reports",
    why: null,
  });
});

it.for(["direct_reports", "self"] as const)("Act as on %s is no risk", (scope) => {
  const draft = { grants: [grant(["act_as"], scope)], operations: [] };

  expect(profileRisks(NEW_PROFILE, draft)).toEqual([]);
});

it("keeping an existing Act as on Everyone is no risk", () => {
  const loaded = { grants: [grant(["read", "act_as"], "all")], operations: [] };
  const draft = {
    grants: [grant(["read", "act_as"], "all"), grant(["read"], "self")],
    operations: [],
  };

  expect(profileRisks(loaded, draft)).toEqual([]);
});

it("Delete on people at Direct reports is a risk", () => {
  const loaded = { grants: [grant(["read"], "all")], operations: [] };
  const draft = {
    grants: [grant(["delete"], "direct_reports"), grant(["read"], "all")],
    operations: [],
  };

  expect(profileRisks(loaded, draft)).toEqual([{ kind: "DELETE_PEOPLE", scope: "direct_reports" }]);
});

it("Delete on another object is no risk", () => {
  const draft = {
    grants: [{ object: "acme.example.item", actions: ["delete"] as const, scope: "all" as const }],
    operations: [],
  };

  expect(profileRisks(NEW_PROFILE, draft)).toEqual([]);
});

it("Delete on people at Direct reports is no risk when the profile already deletes Everyone", () => {
  const loaded = { grants: [grant(["delete"], "all")], operations: [] };
  const draft = {
    grants: [grant(["delete"], "direct_reports"), grant(["delete"], "all")],
    operations: [],
  };

  expect(profileRisks(loaded, draft)).toEqual([]);
});

it("a sensitive field ticked for View at All reports is a risk", () => {
  const loaded = { grants: [grant(["read"], "all_reports")], operations: [] };
  const draft = {
    grants: [{ ...grant(["read"], "all_reports"), sensitiveFields: [NI] }],
    operations: [],
  };

  const risks = profileRisks(loaded, draft);

  expect(risks).toEqual([
    {
      kind: "SENSITIVE_FIELD",
      object: "employee",
      field: NI,
      action: "read",
      scope: "all_reports",
    },
  ]);
  expect(riskLabel(risks[0]!, OBJECTS)).toEqual({
    name: "Profiles: National Insurance number (sensitive) · View · All reports",
    why: null,
  });
});

it("a sensitive field already named on Everyone is no risk at All reports", () => {
  const loaded = { grants: [{ ...grant(["read"], "all"), sensitiveFields: [NI] }], operations: [] };
  const draft = {
    grants: [
      { ...grant(["read"], "all_reports"), sensitiveFields: [NI] },
      { ...grant(["read"], "all"), sensitiveFields: [NI] },
    ],
    operations: [],
  };

  expect(profileRisks(loaded, draft)).toEqual([]);
});

it("adding Edit on a sensitive field that only had View is a risk", () => {
  const loaded = { grants: [{ ...grant(["read"], "all"), sensitiveFields: [NI] }], operations: [] };
  const draft = {
    grants: [
      { ...grant(["read"], "all"), sensitiveFields: [NI] },
      { ...grant(["update"], "all"), fields: [], sensitiveFields: [NI] },
    ],
    operations: [],
  };

  expect(profileRisks(loaded, draft)).toEqual([
    { kind: "SENSITIVE_FIELD", object: "employee", field: NI, action: "update", scope: "all" },
  ]);
});

it("gaining Manage permissions is a risk named Manage permissions, with why", () => {
  const loaded = { grants: [], operations: ["MANAGE_WORKSPACE"] };
  const draft = { grants: [], operations: ["MANAGE_WORKSPACE", "MANAGE_PERMISSIONS"] };

  const risks = profileRisks(loaded, draft);

  expect(risks).toEqual([{ kind: "MANAGE_PERMISSIONS" }]);
  expect(riskLabel(risks[0]!, OBJECTS)).toEqual({
    name: "Manage permissions",
    why: "edit every profile and give profiles to anyone, themselves included.",
  });
});

it("Admin keeping Manage permissions is no risk", () => {
  const admin = { grants: [], operations: ["MANAGE_WORKSPACE", "MANAGE_PERMISSIONS"] };

  const draft = { ...admin, grants: [grant(["read"], "self")] };

  expect(profileRisks(admin, draft)).toEqual([]);
});

it("Reset to built-in on an Admin without Manage permissions is a risk", () => {
  const edited = { grants: [], operations: ["MANAGE_WORKSPACE"] };
  const reset = { grants: [], operations: ["MANAGE_WORKSPACE", "MANAGE_PERMISSIONS"] };

  expect(profileRisks(edited, reset)).toEqual([{ kind: "MANAGE_PERMISSIONS" }]);
});

it("a new profile with Delete on people lists it, named Profiles: Delete · Direct reports", () => {
  const draft = { grants: [grant(["delete"], "direct_reports")], operations: [] };

  const risks = profileRisks(NEW_PROFILE, draft);

  expect(risks).toEqual([{ kind: "DELETE_PEOPLE", scope: "direct_reports" }]);
  expect(riskLabel(risks[0]!, OBJECTS)).toEqual({
    name: "Profiles: Delete · Direct reports",
    why: null,
  });
});

it("unticking anything is no risk", () => {
  const loaded = {
    grants: [
      { ...grant(["read", "delete", "act_as"], "all"), sensitiveFields: [NI] },
      { ...grant(["update"], "all"), fields: [], sensitiveFields: [NI] },
    ],
    operations: ["MANAGE_PERMISSIONS"],
  };

  expect(profileRisks(loaded, NEW_PROFILE)).toEqual([]);
});

it("deactivating Admin is a risk", () => {
  expect(deactivationRisk({ key: "ADMIN", active: true, peopleCount: 0 })).toBe(
    "DEACTIVATES_ADMIN",
  );
});

it("deactivating a custom profile two people hold is a risk", () => {
  expect(deactivationRisk({ key: HR, active: true, peopleCount: 2 })).toBe(
    "DEACTIVATES_PROFILE_HELD_BY_PEOPLE",
  );
});

it.for([1, 0])("deactivating a custom profile %i people hold is no risk", (peopleCount) => {
  expect(deactivationRisk({ key: HR, active: true, peopleCount })).toBe(null);
});

it("activating a profile is no risk", () => {
  expect(deactivationRisk({ key: "ADMIN", active: false, peopleCount: 5 })).toBe(null);
});

it("keeping a loaded restricted document grant is no risk", () => {
  const loaded = { grants: [restrictedDocument({ category: ["certificates"] })], operations: [] };
  const draft = {
    grants: [restrictedDocument({ category: ["certificates"] })],
    operations: [],
  };

  expect(profileRisks(loaded, draft)).toEqual([]);
});

it("removing a loaded restricted document grant is no risk", () => {
  const loaded = { grants: [restrictedDocument({ category: ["certificates"] })], operations: [] };

  expect(profileRisks(loaded, NEW_PROFILE)).toEqual([]);
});

it("changing a restriction value only is no risk", () => {
  const loaded = { grants: [restrictedDocument({ category: ["certificates"] })], operations: [] };
  const draft = { grants: [restrictedDocument({ category: ["contract"] })], operations: [] };

  expect(profileRisks(loaded, draft)).toEqual([]);
});

function restrictedDocument(onlyRecords: Record<string, readonly string[]>) {
  return {
    object: "document",
    actions: ["read"] as const,
    scope: "all" as const,
    onlyRecords,
  };
}

function grant(
  actions: readonly ("read" | "update" | "delete" | "act_as")[],
  scope: "self" | "direct_reports" | "all_reports" | "managers" | "all",
) {
  return { object: "employee", actions, scope };
}

const NI = "example.nationalInsuranceNumber";

const HR = "custom.00000000-0000-4000-8000-000000000001";

const NEW_PROFILE = { grants: [], operations: [] };

const OBJECTS = [
  {
    object: "employee",
    fields: [{ name: NI, label: "National Insurance number", sensitive: true }],
  },
];
