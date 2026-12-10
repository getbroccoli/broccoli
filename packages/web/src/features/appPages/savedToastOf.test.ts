import { describe, expect, it } from "vitest";

import { savedToastOf } from "./savedToastOf";

describe("savedToastOf", () => {
  it("uses the action's message", () => {
    expect(savedToastOf({ message: "Space “A10” booked for today" })).toBe(
      "Space “A10” booked for today",
    );
  });

  it("uses the default message when there is no result", () => {
    expect(savedToastOf(null)).toBe("Saved.");
  });

  it("uses the default message when the result has no message", () => {
    expect(savedToastOf({ label: "A10" })).toBe("Saved.");
  });

  it("uses the default message when the result's message is a number", () => {
    expect(savedToastOf({ message: 42 })).toBe("Saved.");
  });

  it("uses the default message when the result's message is empty", () => {
    expect(savedToastOf({ message: "" })).toBe("Saved.");
  });
});
