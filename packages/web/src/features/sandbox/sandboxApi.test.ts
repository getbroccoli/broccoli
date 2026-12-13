import { expect, it } from "vitest";

import { nameRefusalOf } from "./sandboxApi";

it("reads the sample name a refused link reached nobody for", () => {
  expect(nameRefusalOf({ reason: "UNKNOWN_PERSON", personName: "Daniel Okafur" })).toEqual({
    reason: "UNKNOWN_PERSON",
    personName: "Daniel Okafur",
  });
});

it("reads an ambiguous sample name apart from an unknown one", () => {
  expect(nameRefusalOf({ reason: "AMBIGUOUS_PERSON", personName: "Daniel Okafor" })).toEqual({
    reason: "AMBIGUOUS_PERSON",
    personName: "Daniel Okafor",
  });
});

it.each([
  ["the link refusal", { message: "This sign-in link has expired or was already used." }],
  ["an empty answer", {}],
  ["a reason it does not know", { reason: "SOMETHING_ELSE", personName: "Sophie Turner" }],
  ["a name that is not text", { reason: "UNKNOWN_PERSON", personName: 42 }],
])("leaves %s to the link refusal", (_name, body) => {
  expect(nameRefusalOf(body)).toBeNull();
});
