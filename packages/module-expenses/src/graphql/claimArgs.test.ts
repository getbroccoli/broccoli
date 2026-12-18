import { describe, expect, it } from "vitest";

import { selectionOf } from "./claimArgs";

describe("selectionOf", () => {
  it("copies filters and leaves page args behind", () => {
    const query = {
      statuses: ["TO_PAY" as const],
      employeeIds: ["11111111-1111-4111-8111-111111111111"],
      first: null,
      after: "cursor",
    };

    const selection = selectionOf(query);

    expect(selection.statuses).toEqual(["to_pay"]);
    expect(selection.employeeIds).toEqual(query.employeeIds);
    expect(selection).not.toHaveProperty("first");
    expect(selection).not.toHaveProperty("after");
  });
});
