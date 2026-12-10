import { PERMISSION_PROFILES } from "@getbroccoli/sdk/security";
import { expect, it } from "vitest";

import { permissionCatalog } from "./permissionCatalog";

it("offers no document object", () => {
  expect(permissionCatalog(PERMISSION_PROFILES, {})).not.toHaveProperty("document");
});
