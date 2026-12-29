import { expect, it } from "vitest";

import { type CustomField, customRecordFields } from "./customFieldDescription";

it.for([
  { type: "DATE", stored: "2026-12-11", shown: "11 Dec 2026" },
  { type: "NUMBER", stored: "1650", shown: "1,650" },
  { type: "NUMBER", stored: "0.8612", shown: "0.8612" },
  { type: "NUMBER", stored: "1,650", shown: "1,650" },
  { type: "NUMBER", stored: "abc", shown: "abc" },
] as const)("shows a stored $type of $stored as $shown", ({ type, stored, shown }) => {
  const field: CustomField = {
    id: "field",
    label: "Field",
    type,
    options: [],
    shownWhen: null,
  };

  expect(customRecordFields([field])[0]!.format(stored)).toBe(shown);
});
