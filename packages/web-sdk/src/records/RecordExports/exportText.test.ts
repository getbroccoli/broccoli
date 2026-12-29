import { describe, expect, it } from "vitest";

import { emptyColumnsText, recordCountText, rowCountText } from "./exportText";

describe("recordCountText", () => {
  const words = { one: "claim", other: "claims" };

  it.each([
    [0, "0 claims"],
    [1, "1 claim"],
    [1200, "1,200 claims"],
  ])("says %i as %s", (count, text) => {
    expect(recordCountText(count, words)).toBe(text);
  });
});

describe("rowCountText", () => {
  it.each([
    [1, 1, "1 row"],
    [3, 3, "3 of 3 rows"],
    [50, 1200, "First 50 of 1,200 rows"],
  ])("says %i shown of %i as %s", (shown, total, text) => {
    expect(rowCountText(shown, total)).toBe(text);
  });
});

describe("emptyColumnsText", () => {
  it("gives each column its own sentence", () => {
    const columns = [
      { header: "Account", rowCount: 1 },
      { header: "Tax code", rowCount: 4 },
    ];

    expect(emptyColumnsText(columns)).toBe(
      "Account is empty on 1 row. Tax code is empty on 4 rows.",
    );
  });
});
