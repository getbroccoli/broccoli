import fc from "fast-check";
import type { Grant, RecordAction, Scope } from "@getbroccoli/sdk/security";
import { expect, test } from "vitest";

import { explainPermission, type FixedRule, type ProfileGrantOf } from "./permissionCheck";

const NI = "example.nationalInsuranceNumber";

test("invariant: the reason is allowed exactly when the verdict is", () => {
  fc.assert(
    fc.property(fc.boolean(), questionArbitrary(), (allowed, question) => {
      const { reason } = explainPermission({ ...question, allowed });

      expect(reason.startsWith("ALLOWED_")).toBe(allowed);
    }),
  );
});

test("invariant: a grant on every field never names a sensitive field", () => {
  fc.assert(
    fc.property(
      fc.constantFrom<RecordAction>("read", "update"),
      fc.array(profileGrantArbitrary({ fields: "*", sensitiveFields: [] })),
      reachingScopesArbitrary(),
      (action, heldGrants, reachingScopes) => {
        const { reason } = explainPermission({
          allowed: false,
          writeMode: null,
          action,
          object: "employee",
          field: NI,
          sensitive: true,
          heldGrants,
          removedGrants: [],
          reachingScopes,
          fixedRule: null,
        });

        expect(reason).toBe("REFUSED_SENSITIVE_FIELD_NOT_NAMED");
      },
    ),
  );
});

test("invariant: a fixed rule wins over a removed built-in grant", () => {
  fc.assert(
    fc.property(
      questionArbitrary(),
      fc.constantFrom<FixedRule>(
        "REFUSED_OWNER_NEVER_DELETED",
        "REFUSED_NEVER_ACTS_AS_THEMSELVES",
        "REFUSED_ACT_AS_NEEDS_THEIR_PROFILES",
      ),
      (question, fixedRule) => {
        const removed: ProfileGrantOf = {
          profile: "EMPLOYEE",
          grant: {
            key: "employee.removed.all",
            object: "employee",
            actions: [question.action],
            scope: "all",
          },
        };

        const { reason } = explainPermission({
          ...question,
          allowed: false,
          removedGrants: [removed],
          fixedRule,
        });

        expect(reason).toBe(fixedRule);
      },
    ),
  );
});

const ACTIONS: readonly RecordAction[] = ["create", "read", "update", "delete", "act_as"];
const SCOPES: readonly Scope[] = ["self", "direct_reports", "all_reports", "managers", "all"];

/** A question about one employee, with any grants, reach and fixed rule. */
function questionArbitrary() {
  return fc
    .record({
      action: fc.constantFrom(...ACTIONS),
      request: fc.boolean(),
      field: fc.constantFrom(null, "jobTitle", NI),
      heldGrants: fc.array(profileGrantArbitrary()),
      removedGrants: fc.array(profileGrantArbitrary()),
      reachingScopes: reachingScopesArbitrary(),
      fixedRule: fc.constantFrom<FixedRule | null>(
        null,
        "REFUSED_OWNER_NEVER_DELETED",
        "REFUSED_NEVER_ACTS_AS_THEMSELVES",
        "REFUSED_ACT_AS_NEEDS_THEIR_PROFILES",
      ),
    })
    .map(({ action, request, field, ...rest }) => ({
      ...rest,
      action,
      object: "employee",
      writeMode:
        action === "create" ? (request ? ("request" as const) : ("direct" as const)) : null,
      field: action === "read" || action === "update" ? field : null,
      sensitive: (action === "read" || action === "update") && field === NI,
    }));
}

/** The scopes reaching one subject; `all` always does. */
function reachingScopesArbitrary() {
  return fc
    .subarray(["self", "direct_reports", "all_reports", "managers"] as Scope[])
    .map((scopes): Scope[] => [...scopes, "all"]);
}

function profileGrantArbitrary(limits: Pick<Grant, "fields" | "sensitiveFields"> = {}) {
  return fc
    .record({
      profile: fc.constantFrom("EMPLOYEE", "ADMIN", "custom.hr"),
      actions: fc.subarray([...ACTIONS], { minLength: 1 }),
      scope: fc.constantFrom(...SCOPES),
      fields: fc.constantFrom<Grant["fields"]>(undefined, "*", ["jobTitle"], []),
      sensitiveFields: fc.constantFrom<Grant["sensitiveFields"]>(undefined, [NI]),
    })
    .map(({ profile, actions, scope, ...fieldLimits }): ProfileGrantOf => ({
      profile,
      grant: {
        key: `${profile}.${actions.join("_")}.${scope}`,
        object: "employee",
        actions,
        scope,
        ...fieldLimits,
        ...limits,
      },
    }));
}
