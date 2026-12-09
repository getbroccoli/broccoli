import { defineWebModule, WEB_SDK_VERSION } from "@getbroccoli/web-sdk/module";
import { expect, it } from "vitest";

import { agentParts } from "@/features/mcpAgents";
import { historyCauses } from "@/features/records";
import { appMenuItems, settingsMenuItems } from "@/shell";

import { addWebModules } from "./addWebModules";

it("adds a module's parts to their extension points", () => {
  const definition = defineWebModule({
    id: "leave",
    webSdkRange: "^0.1.0",
    parts: {
      appMenu: [{ to: "/time-off", label: "Time off" }],
      historyCauses: { LEAVE_REQUESTED: "Requested leave" },
      agent: {
        prompts: ["How much leave do I have?"],
        abilities: ["Check your allowance"],
        change: "Ask for leave",
        writePromise: "Asks for leave",
        toolLabels: { request_leave: "Requested leave" },
      },
    },
  });
  const enabled = new Set([definition.id]);

  addWebModules([definition]);

  expect(appMenuItems.partsOf(enabled)).toEqual([definition.parts.appMenu]);
  expect(historyCauses.partsOf(enabled)).toEqual([definition.parts.historyCauses]);
  expect(agentParts.partsOf(enabled)).toEqual([definition.parts.agent]);
});

it("keeps menu parts in definition order", () => {
  const reports = menuModule("reports", "Reports");
  const benefits = menuModule("benefits", "Benefits");

  addWebModules([reports, benefits]);

  expect(appMenuItems.partsOf(new Set([benefits.id, reports.id]))).toEqual([
    reports.parts.appMenu,
    benefits.parts.appMenu,
  ]);
});

it("leaves a turned-off module out of the app menu", () => {
  addWebModules([menuModule("expenses", "Expenses")]);

  expect(appMenuItems.partsOf(new Set())).toEqual([]);
});

it("preserves the settings menu when a module only adds an app menu part", () => {
  const before = settingsMenuItems.allParts();

  addWebModules([menuModule("payroll", "Payroll")]);

  expect(settingsMenuItems.allParts()).toEqual(before);
});

it("ignores a part no extension point takes", () => {
  const parts = { appMenu: [{ to: "/time-off" as const, label: "Reviews" }], preview: true };
  const reviews = defineWebModule({ id: "reviews", webSdkRange: "^0.1.0", parts });

  addWebModules([reviews]);

  expect(appMenuItems.partsOf(new Set(["reviews"]))).toEqual([reviews.parts.appMenu]);
});

it("refuses duplicate module ids before adding either menu part", () => {
  const balances = menuModule("allowances", "Balances");
  const adjustments = menuModule("allowances", "Adjustments");
  const before = appMenuItems.allParts();

  expect(() => addWebModules([balances, adjustments])).toThrow(
    new Error("The web module allowances is defined twice"),
  );
  expect(appMenuItems.allParts()).toEqual(before);
});

it("refuses an incompatible web SDK range before adding either menu part", () => {
  const first = menuModule("training", "Training");
  const incompatible = menuModule("travel", "Travel", "^9.0.0");
  const before = appMenuItems.allParts();

  expect(() => addWebModules([first, incompatible])).toThrow(
    new Error(
      `The web module travel was built for web SDK ^9.0.0, but this app has web SDK ${WEB_SDK_VERSION}.`,
    ),
  );
  expect(appMenuItems.allParts()).toEqual(before);
});

function menuModule(id: string, label: string, webSdkRange = "^0.1.0") {
  return defineWebModule({ id, webSdkRange, parts: { appMenu: [{ to: "/time-off", label }] } });
}
