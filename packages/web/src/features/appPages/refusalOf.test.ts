import { CombinedGraphQLErrors } from "@apollo/client";
import { describe, expect, it } from "vitest";

import { refusalOf } from "./refusalOf";

describe("refusalOf", () => {
  it("shows nothing before a refusal", () => {
    expect(refusalOf(null, undefined, new Set())).toBeNull();
  });

  it("shows the action's own refusal", () => {
    const conflict = {
      __typename: "ConflictError",
      message: "An asset with this name already exists.",
    };
    expect(refusalOf(conflict, undefined, new Set())).toBe(
      "An asset with this name already exists.",
    );
  });

  it("asks to check the values when invalid input has no message", () => {
    expect(refusalOf({ __typename: "InvalidInputError", message: " " }, undefined, new Set())).toBe(
      "Check the values and try again.",
    );
  });

  it("shows nothing when every refused field shows the refusal under it", () => {
    const invalid = {
      __typename: "InvalidInputError",
      message: "The input is invalid.",
      fields: [{ field: "status", code: "invalid_value" }],
    };
    expect(refusalOf(invalid, undefined, new Set(["status"]))).toBeNull();
  });

  it("shows the message when a refused field is not in the page's forms", () => {
    const invalid = {
      __typename: "InvalidInputError",
      message: "The input is invalid.",
      fields: [
        { field: "status", code: "invalid_value" },
        { field: "done", code: "invalid_type" },
      ],
    };
    expect(refusalOf(invalid, undefined, new Set(["status"]))).toBe("The input is invalid.");
  });

  it("shows the message when the refused field is not on the page", () => {
    const invalid = {
      __typename: "InvalidInputError",
      message: "The input is invalid.",
      fields: [{ field: "done", code: "invalid_type" }],
    };
    expect(refusalOf(invalid, undefined, new Set(["status"]))).toBe("The input is invalid.");
  });

  it("shows a missing right's message", () => {
    const forbidden = new CombinedGraphQLErrors({
      errors: [{ message: "You can't change assets.", extensions: { code: "FORBIDDEN" } }],
    });
    expect(refusalOf(null, forbidden, new Set())).toBe("You can't change assets.");
  });

  it("shows a general failure for an unexpected error", () => {
    expect(refusalOf(null, new Error("network"), new Set())).toBe(
      "This could not be saved. Try again.",
    );
  });
});
