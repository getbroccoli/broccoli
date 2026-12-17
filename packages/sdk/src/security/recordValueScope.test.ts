import { expect, it } from "vitest";

import type { Grant } from "./permissions";
import { reachesRecordValue, recordValueScope } from "./recordValueScope";
import { ScopeResolver } from "./scopeResolver";
import type { RecordValue } from "./securityContext";

it.each(malformedOnlyRecords())(
  "a grant whose stored onlyRecords is %s reaches nothing",
  (_, onlyRecords) => {
    const grant = narrowedRead(onlyRecords);

    expect(reachesRecordValue(grant, "document", "read", CONTRACT, false)).toBe(false);
  },
);

it.each(malformedOnlyRecords())(
  "a record value scope from a stored onlyRecords that is %s is none",
  async (_, onlyRecords) => {
    const grants = [narrowedRead(onlyRecords)];

    expect(
      await recordValueScope(
        grants,
        new ScopeResolver(null, null),
        "document",
        "read",
        CONTRACT,
        false,
      ),
    ).toBe("none");
  },
);

const CONTRACT: RecordValue = { property: "category", value: "contract", sensitive: false };

/** A read grant on every document narrowed by a stored, possibly malformed, `onlyRecords`. */
function narrowedRead(onlyRecords: unknown): Grant {
  return {
    key: "custom.read",
    object: "document",
    actions: ["read"],
    scope: "all",
    onlyRecords: onlyRecords as Grant["onlyRecords"],
  };
}

/** Stored `onlyRecords` shapes no valid grant has, by what they are. */
function malformedOnlyRecords(): [string, unknown][] {
  return [
    ["null", null],
    ["a list", [{ category: ["contract"] }]],
    ["a string", "category"],
    ["two properties", { category: ["contract"], status: ["contract"] }],
    ["a value that is not a list", { category: { contract: true } }],
  ];
}
