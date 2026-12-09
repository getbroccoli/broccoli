import { expect, it } from "vitest";
import { SDK_VERSION } from "@getbroccoli/sdk/module";
import webSdkPackage from "@getbroccoli/web-sdk/package.json" with { type: "json" };

import { MODULE_GUIDE } from "./moduleGuide";

it("names the running SDK versions in the module guide", () => {
  expect(MODULE_GUIDE).toContain(`@getbroccoli/sdk ${SDK_VERSION}`);
  expect(MODULE_GUIDE).toContain(`@getbroccoli/web-sdk ${webSdkPackage.version}`);
});

it("leaves no unresolved placeholders in the module guide", () => {
  expect(MODULE_GUIDE).not.toContain("{{");
});
