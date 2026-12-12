import { CombinedGraphQLErrors } from "@apollo/client";
import { PayloadFailure } from "@getbroccoli/web-sdk/data";
import { describe, expect, it } from "vitest";

import { partitionFieldErrors, refusalOf, refusedOutcome } from "./refusalOf";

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

  it("shows only the hidden field’s reason when another field shows its reason inline", () => {
    const invalid = {
      __typename: "InvalidInputError",
      message: "The input is invalid.",
      fields: [
        { field: "status", code: "invalid_value", message: "Choose an open claim." },
        { field: "month", code: "invalid_type", message: "This payroll month is closed." },
      ],
    };
    expect(refusalOf(invalid, undefined, new Set(["status"]))).toBe(
      "This payroll month is closed.",
    );
  });

  it("uses the field code when a hidden field has no message", () => {
    const invalid = {
      __typename: "InvalidInputError",
      message: "The input is invalid.",
      fields: [{ field: "done", code: "invalid_value" }],
    };
    expect(refusalOf(invalid, undefined, new Set(["status"]))).toBe("Choose one of the options.");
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

describe("partitionFieldErrors", () => {
  it("keeps a field the submitted form cannot show in the alert", () => {
    const submittedForm = {};
    const known = { field: "title", code: "taken", message: "Another item has this title." };
    const missing = { field: "notes", code: "invalid_value" };

    expect(
      partitionFieldErrors([known, missing], submittedForm, [
        { form: submittedForm, field: "title" },
      ]),
    ).toEqual({ inline: [known], alert: [missing] });
  });

  it("keeps a same-named field in the alert when only a different form renders it", () => {
    const submittedForm = {};
    const otherForm = {};
    const denied = { field: "approvalState", code: "invalid_value" };

    expect(
      partitionFieldErrors([denied], submittedForm, [{ form: otherForm, field: "approvalState" }]),
    ).toEqual({ inline: [], alert: [denied] });
  });
});

it("keeps the saved field's refusal inline and shows the hidden field's reason in the alert", () => {
  const status = { field: "status", code: "invalid_value", message: "Choose an open claim." };
  const month = { field: "month", code: "invalid_value", message: "This payroll month is closed." };
  const error = new PayloadFailure({
    __typename: "InvalidInputError",
    message: "The input is invalid.",
    fields: [status, month],
  });

  expect(refusedOutcome(error, null, [], "status")).toEqual({
    status: "refused",
    fieldErrors: [status],
    alert: true,
    reason: month.message,
  });
});
