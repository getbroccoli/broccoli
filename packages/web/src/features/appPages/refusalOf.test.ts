import { CombinedGraphQLErrors } from "@apollo/client";
import { describe, expect, it } from "vitest";

import { refusalOf } from "./refusalOf";

describe("refusalOf", () => {
  it("shows nothing before a refusal", () => {
    expect(refusalOf(null, undefined)).toBeNull();
  });

  it("shows the action's own refusal", () => {
    const conflict = {
      __typename: "ConflictError",
      message: "An asset with this name already exists.",
    };
    expect(refusalOf(conflict, undefined)).toBe("An asset with this name already exists.");
  });

  it("asks to check the values when invalid input has no message", () => {
    expect(refusalOf({ __typename: "InvalidInputError", message: " " }, undefined)).toBe(
      "Check the values and try again.",
    );
  });

  it("shows a missing right's message", () => {
    const forbidden = new CombinedGraphQLErrors({
      errors: [{ message: "You can't change assets.", extensions: { code: "FORBIDDEN" } }],
    });
    expect(refusalOf(null, forbidden)).toBe("You can't change assets.");
  });

  it("shows a general failure for an unexpected error", () => {
    expect(refusalOf(null, new Error("network"))).toBe("This could not be saved. Try again.");
  });
});
