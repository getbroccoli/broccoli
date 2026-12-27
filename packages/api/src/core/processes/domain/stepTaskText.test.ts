import { expect, test } from "vitest";

import { filled } from "./stepTaskText";

test("a task's text names the person, what they answered, and a date as people read it", () => {
  const event = {
    id: "event-1",
    type: "processes.form_submitted",
    payload: { app: "Payroll", until: "2027-06-30", code: "2027-13-45" },
  };

  expect(
    filled(
      "{firstName}: {event.app} until {event.until}, {event.code}",
      { firstName: "Alex" },
      event,
    ),
  ).toBe("Alex: Payroll until 30 Jun 2027, 2027-13-45");
});

test("a name or an answer that is missing leaves no placeholder behind", () => {
  expect(filled("Help {firstName}{event.app}", null, null)).toBe("Help them");
});
