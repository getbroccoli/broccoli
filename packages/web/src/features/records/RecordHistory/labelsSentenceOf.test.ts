import { expect, it } from "vitest";

import { labelsSentenceOf } from "./labelsSentenceOf";

it("reads a label added as a sentence", () => {
  expect(labelsSentenceOf([{ field: "labels", oldValue: null, newValue: "Bug" }])).toBe(
    "added the label Bug",
  );
});

it("names several labels added in one line", () => {
  const changes = ["Bug", "Urgent"].map((name) => ({
    field: "labels",
    oldValue: null,
    newValue: name,
  }));

  expect(labelsSentenceOf(changes)).toBe("added the labels Bug, Urgent");
});

it("reads labels removed as a sentence", () => {
  expect(labelsSentenceOf([{ field: "labels", oldValue: "Bug", newValue: null }])).toBe(
    "removed the label Bug",
  );
});

it("reads labels added and removed as two sentences", () => {
  const changes = [
    { field: "labels", oldValue: null, newValue: "Urgent" },
    { field: "labels", oldValue: "Bug", newValue: null },
  ];

  expect(labelsSentenceOf(changes)).toBe("added the label Urgent and removed the label Bug");
});

it("leaves the older lines that stored both name lists as JSON", () => {
  const changes = [{ field: "labels", oldValue: '["Bug"]', newValue: '["Bug","Urgent"]' }];

  expect(labelsSentenceOf(changes)).toBeNull();
});

it("leaves a line of another field alone", () => {
  expect(labelsSentenceOf([{ field: "jobTitle", oldValue: null, newValue: "Lead" }])).toBeNull();
});
