import { describe, expect, it } from "vitest";

import { savedToastOf } from "./savedToastOf";

describe("savedToastOf", () => {
  it("uses the action's message", () => {
    expect(savedToastOf({ message: "Space “A10” booked for today" })).toBe(
      "Space “A10” booked for today",
    );
  });

  it("shows no toast when there is no result", () => {
    expect(savedToastOf(null)).toBeNull();
  });

  it("shows no toast when the result has no message", () => {
    expect(savedToastOf({ label: "A10" })).toBeNull();
  });

  it("shows no toast when the result's message is a number", () => {
    expect(savedToastOf({ message: 42 })).toBeNull();
  });

  it("shows no toast when the result's message is empty", () => {
    expect(savedToastOf({ message: "" })).toBeNull();
  });
});
