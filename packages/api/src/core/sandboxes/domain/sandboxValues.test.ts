import { expect, test } from "vitest";
import {
  agentMayRead,
  effectiveStartingData,
  supportsSandboxPackages,
  type StartingData,
} from "./sandboxValues";

const cases = [
  ["DEMO_DATA", false, true, "DEMO_DATA"],
  ["DEMO_DATA", true, true, "FULL_SNAPSHOT"],
  ["LIVE_SETTINGS_WITH_DEMO_PEOPLE", false, false, "LIVE_SETTINGS_WITH_DEMO_PEOPLE"],
  ["LIVE_SETTINGS_WITH_DEMO_PEOPLE", true, false, "FULL_SNAPSHOT"],
  ["MASKED_SNAPSHOT", false, false, "MASKED_SNAPSHOT"],
  ["MASKED_SNAPSHOT", true, false, "FULL_SNAPSHOT"],
  ["FULL_SNAPSHOT", false, false, "DEMO_DATA"],
  ["FULL_SNAPSHOT", true, true, "FULL_SNAPSHOT"],
] as const satisfies readonly (readonly [StartingData, boolean, boolean, StartingData])[];

test.for(cases)("agent access to %s with live copy %s is %s", ([startingData, on, allowed]) => {
  expect(agentMayRead(startingData, on)).toBe(allowed);
});

test.for(cases)(
  "selects starting data for %s with live copy %s",
  ([startingData, on, , effective]) => {
    expect(effectiveStartingData(startingData, on)).toBe(effective);
  },
);

test.for([true, false])("packages on a full snapshot follow live copy %s", (on) => {
  expect(supportsSandboxPackages("FULL_SNAPSHOT", ["example"], on)).toBe(on);
});
