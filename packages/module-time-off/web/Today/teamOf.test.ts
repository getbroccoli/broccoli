import { expect, it } from "vitest";

import { teamOf } from "./teamOf";

it("includes the viewer's manager, peers and direct reports only", () => {
  const viewer = { id: "viewer", managerId: "manager" };
  const people = [
    { id: "manager", managerId: null },
    viewer,
    { id: "peer", managerId: "manager" },
    { id: "report", managerId: "viewer" },
    { id: "other", managerId: "peer" },
  ];

  expect(teamOf(people, viewer)).toEqual(new Set(["manager", "peer", "report"]));
});

it("includes only direct reports when the viewer has no manager", () => {
  const people = [
    { id: "other", managerId: null },
    { id: "report", managerId: "viewer" },
  ];

  expect(teamOf(people, { id: "viewer", managerId: null })).toEqual(new Set(["report"]));
});
