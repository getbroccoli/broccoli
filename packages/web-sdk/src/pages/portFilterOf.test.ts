import { expect, it } from "vitest";

import { portFilterOf } from "./portFilterOf";

it("maps a notIn condition to notInJson", () => {
  expect(portFilterOf({ field: "status", notIn: ["planned"] })).toEqual({
    field: "status",
    notInJson: ["planned"],
  });
});

it("keeps an in condition mapped to inJson", () => {
  expect(portFilterOf({ field: "status", in: ["planned"] })).toEqual({
    field: "status",
    inJson: ["planned"],
  });
});
