import { expect, it } from "vitest";

import { failureText } from "./failureText";

it("has nothing to say of a change that did not fail", () => {
  expect(failureText({ payloadError: null })).toBeUndefined();
});

it("gives the refusal's own reason", () => {
  expect(failureText({ payloadError: { message: "This claim is already paid." } })).toBe(
    "This claim is already paid.",
  );
});

it("gives the API's reason for a request it refused", () => {
  const error = Object.assign(new Error("There is no such expense."), { errors: [] });

  expect(failureText({ error })).toBe("There is no such expense.");
});

it("says no answer came back instead of the browser's words", () => {
  expect(failureText({ error: new TypeError("Failed to fetch") })).toBe(
    "No answer from Broccoli. Check your connection and try again.",
  );
});
