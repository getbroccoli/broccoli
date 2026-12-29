import { describe, expect, it } from "vitest";

import { labelColoursForNew } from "./labelColours";

describe("labelColoursForNew", () => {
  it("offers six colours, the ones no label uses first", () => {
    const colours = labelColoursForNew(["GREY", "RED"]);

    expect(colours).toHaveLength(6);
    expect(colours.slice(0, 2)).toEqual(["ORANGE", "YELLOW"]);
  });

  it("offers six colours once every colour is taken", () => {
    const colours = labelColoursForNew([
      "GREY",
      "RED",
      "ORANGE",
      "YELLOW",
      "GREEN",
      "TEAL",
      "BLUE",
      "PURPLE",
      "PINK",
      "BROWN",
    ]);

    expect(colours).toEqual(["GREY", "RED", "ORANGE", "YELLOW", "GREEN", "TEAL"]);
  });
});
