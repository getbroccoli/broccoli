import { expect, it } from "vitest";

import { cardSentence, peopleCountLabel } from "./orgChartSentence";

it("reads a full card as one sentence", () => {
  const sentence = cardSentence(person(), "Romain Bouchard", 32);

  expect(sentence).toBe(
    "Anna Müller, Engineering Lead, Engineering, London, reports to Romain Bouchard, 32 direct reports",
  );
});

it("reads one report in the singular", () => {
  const sentence = cardSentence(person(), "Romain Bouchard", 1);

  expect(sentence).toBe(
    "Anna Müller, Engineering Lead, Engineering, London, reports to Romain Bouchard, 1 direct report",
  );
});

it("leaves out a missing job title, department and location", () => {
  const bare = person({ jobTitle: null, department: null, location: null });

  expect(cardSentence(bare, "Romain Bouchard", 3)).toBe(
    "Anna Müller, reports to Romain Bouchard, 3 direct reports",
  );
});

it("leaves out an empty job title", () => {
  const sentence = cardSentence(person({ jobTitle: "" }), "Romain Bouchard", 3);

  expect(sentence).toBe(
    "Anna Müller, Engineering, London, reports to Romain Bouchard, 3 direct reports",
  );
});

it('has no "reports to" for a person without a manager', () => {
  const sentence = cardSentence(person(), null, 32);

  expect(sentence).toBe("Anna Müller, Engineering Lead, Engineering, London, 32 direct reports");
});

it("gives no count for a person without reports", () => {
  const sentence = cardSentence(person(), "Romain Bouchard", 0);

  expect(sentence).toBe(
    "Anna Müller, Engineering Lead, Engineering, London, reports to Romain Bouchard",
  );
});

it("counts the people beside the chart title", () => {
  expect(peopleCountLabel(40)).toBe("40 people");
});

it("counts one person in the singular", () => {
  expect(peopleCountLabel(1)).toBe("1 person");
});

function person(overrides: Partial<Parameters<typeof cardSentence>[0]> = {}) {
  return {
    firstName: "Anna",
    lastName: "Müller",
    jobTitle: "Engineering Lead",
    department: { name: "Engineering" },
    location: { name: "London" },
    ...overrides,
  };
}
