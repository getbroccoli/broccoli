import { expect, it } from "vitest";

import { labelsSentenceOf } from "./labelsSentenceOf";

it("reads a label added as one name to show", () => {
  expect(labelsSentenceOf([{ field: "labels", oldValue: null, newValue: "Bug" }])).toEqual({
    added: ["Bug"],
    removed: [],
  });
});

it("names several labels added in one line", () => {
  const changes = ["Bug", "Urgent"].map((name) => ({
    field: "labels",
    oldValue: null,
    newValue: name,
  }));

  expect(labelsSentenceOf(changes)).toEqual({ added: ["Bug", "Urgent"], removed: [] });
});

it("reads a label removed as one name to show", () => {
  expect(labelsSentenceOf([{ field: "labels", oldValue: "Bug", newValue: null }])).toEqual({
    added: [],
    removed: ["Bug"],
  });
});

it("reads labels added and removed as two lists", () => {
  const changes = [
    { field: "labels", oldValue: null, newValue: "Urgent" },
    { field: "labels", oldValue: "Bug", newValue: null },
  ];

  expect(labelsSentenceOf(changes)).toEqual({ added: ["Urgent"], removed: ["Bug"] });
});

it("keeps a label named like the sentence as one name", () => {
  const changes = [
    { field: "labels", oldValue: null, newValue: "Urgent and removed the label Hold" },
  ];

  expect(labelsSentenceOf(changes)).toEqual({
    added: ["Urgent and removed the label Hold"],
    removed: [],
  });
});

it("keeps a label with commas as one name", () => {
  const changes = ["Ops, urgent", "Bug"].map((name) => ({
    field: "labels",
    oldValue: null,
    newValue: name,
  }));

  expect(labelsSentenceOf(changes)).toEqual({ added: ["Ops, urgent", "Bug"], removed: [] });
});

it("leaves the older lines that stored both name lists as JSON", () => {
  const changes = [{ field: "labels", oldValue: '["Bug"]', newValue: '["Bug","Urgent"]' }];

  expect(labelsSentenceOf(changes)).toBeNull();
});

it("leaves a line of another field alone", () => {
  expect(labelsSentenceOf([{ field: "jobTitle", oldValue: null, newValue: "Lead" }])).toBeNull();
});
