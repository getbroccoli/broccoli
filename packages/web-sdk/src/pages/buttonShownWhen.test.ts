import { expect, it } from "vitest";

import { parsePageSpec } from "./index";

const record = { recordType: "acme.fleet.Job", recordId: { $state: "/route/job/id" } };

it("keeps a button shown while its record's field holds given values", () => {
  const shownWhen = { ...record, field: "status", values: ["planned", "loaded"] };
  const start = { type: "Button", props: { label: "Start", shownWhen } };
  expect(parsePage({ root: "start", elements: { start } }).spec?.elements.start).toMatchObject(
    start,
  );
});

it.for([{ values: [] }, { values: ["planned", "planned"] }, { field: "" }])(
  "refuses a button shown while %j",
  (rule) => {
    const shownWhen = { ...record, field: "status", values: ["planned"], ...rule };
    expect(problemWith({ type: "Button", props: { label: "Start", shownWhen } })).toMatch(
      /^element a has invalid props at shownWhen/,
    );
  },
);

function problemWith(element: unknown) {
  const result = parsePage({ root: "a", elements: { a: element } });
  expect(result.spec).toBeNull();
  return result.problem;
}

function parsePage(input: unknown) {
  return parsePageSpec(input, { kind: "app" });
}
