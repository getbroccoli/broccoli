import { expect, it } from "vitest";

import { readFormAnswers, type StartFormField } from "./startForm";

const FIELDS: StartFormField[] = [
  { key: "app", label: "App", kind: "text", required: true },
  { key: "until", label: "Needed until", kind: "date", required: false },
  { key: "level", label: "Level", kind: "choice", required: false, options: ["Read", "Write"] },
];

it("keeps each field's answer, blanks as null, and drops what the form does not ask", () => {
  const answers = { app: " Payroll ", until: "2027-04-01", level: "", other: "dropped" };

  expect(readFormAnswers(FIELDS, answers)).toEqual({
    app: "Payroll",
    until: "2027-04-01",
    level: null,
  });
});

it("names every answer it refuses", () => {
  const answers = { app: " ", until: "2027-02-30", level: "Admin" };

  expect(() => readFormAnswers(FIELDS, answers)).toThrow(
    expect.objectContaining({
      code: "INVALID_INPUT",
      fieldErrors: [
        { field: "app", code: "required" },
        { field: "until", code: "invalid" },
        { field: "level", code: "invalid" },
      ],
    }),
  );
});
