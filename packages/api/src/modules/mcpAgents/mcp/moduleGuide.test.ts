import { expect, it } from "vitest";
import { SDK_VERSION } from "@getbroccoli/sdk/module";
import webSdkPackage from "@getbroccoli/web-sdk/package.json" with { type: "json" };

import { MODULE_GUIDE, moduleGuideStart } from "./moduleGuide";

it("names the running SDK versions in the module guide", () => {
  expect(MODULE_GUIDE).toContain(`@getbroccoli/sdk ${SDK_VERSION}`);
  expect(MODULE_GUIDE).toContain(`@getbroccoli/web-sdk ${webSdkPackage.version}`);
});

it("leaves no unresolved placeholders in the module guide", () => {
  expect(MODULE_GUIDE).not.toContain("{{");
});

it("names the running SDK versions in the guide's start", () => {
  const start = moduleGuideStart("https://acme.example.com");

  expect(start).toContain(`@getbroccoli/sdk ${SDK_VERSION}`);
  expect(start).toContain(`@getbroccoli/web-sdk ${webSdkPackage.version}`);
});

it("includes the workflow and stops before the module folder section", () => {
  const start = moduleGuideStart("https://acme.example.com");

  expect(start).toContain("## The workflow");
  expect(start).not.toContain("## Your module's folder");
});

it("gives the address of the whole module guide", () => {
  const start = moduleGuideStart("https://acme.example.com");

  expect(start).toContain("https://acme.example.com/api/module-guide");
});

it("names the scaffold command with this build's versions", () => {
  expect(MODULE_GUIDE).toContain("npm create @getbroccoli/module@latest");
  expect(MODULE_GUIDE).toContain(`--sdk ${SDK_VERSION}`);
  expect(MODULE_GUIDE).toContain(`--web-sdk ${webSdkPackage.version}`);
});
