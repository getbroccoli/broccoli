import { PayloadFailure } from "@getbroccoli/web-sdk/data";
import { describe, expect, it } from "vitest";

import { missingFields, refusedFields } from "./changeValues";

const HOLDER = { id: "sam", firstName: "Sam", lastName: "Lee" };

describe("missingFields", () => {
  it.each([
    ["handOut", {}, ["holder", "conditionOut"]],
    ["handOut", { holder: HOLDER, condition: "GOOD" }, []],
    ["takeBack", {}, ["conditionIn"]],
    ["takeBack", { condition: "WORN" }, []],
    ["setLocation", {}, ["location"]],
    ["setLocation", { location: "leeds" }, []],
  ] as const)("%s with %j still needs %j", (change, values, missing) => {
    expect(missingFields(change, values)).toEqual(missing);
  });
});

describe("refusedFields", () => {
  it("puts a refused day on its field", () => {
    const message = "Until can't be before 24 Dec 2026.";
    const refusal = new PayloadFailure({
      message,
      fields: [{ field: "until", code: "invalid", message }],
    });

    expect(refusedFields(refusal)).toEqual({ until: message });
  });

  it("leaves a refusal of anything else to the form", () => {
    const refusal = new PayloadFailure({
      message: "Choose 100 assets or fewer.",
      fields: [{ field: "assetIds", code: "too_big", message: "Choose 100 assets or fewer." }],
    });

    expect(refusedFields(refusal)).toEqual({});
    expect(refusedFields(new Error("offline"))).toEqual({});
  });
});
