import { expect, it } from "vitest";
import type { ModuleGrant } from "@getbroccoli/sdk/security";

import { assembleProfiles } from "./assembleProfiles";

it("refuses a module grant narrowed by onlyRecords", () => {
  const narrowed: ModuleGrant = {
    profile: "EMPLOYEE",
    key: "example.documents",
    object: "document",
    actions: ["read"],
    scope: "self",
    onlyRecords: { category: ["contract"] },
  };

  expect(() => assembleProfiles([{ id: "example", grants: [narrowed] }], [])).toThrow(
    new Error(
      "Module example: grant example.documents narrows records by onlyRecords, which modules may not.",
    ),
  );
});

it("refuses a module Employee grant on document beyond its narrowed built-in grants", () => {
  const reports: ModuleGrant = {
    profile: "EMPLOYEE",
    key: "example.documents",
    object: "document",
    actions: ["read"],
    scope: "all_reports",
  };

  expect(() => assembleProfiles([{ id: "example", grants: [reports] }], [])).toThrow(
    new Error(
      "Module example: grant example.documents gives read on document with scope all_reports, beyond what EMPLOYEE holds.",
    ),
  );
});
