import { expect, it } from "vitest";

import {
  approverName,
  listedApprovals,
  releaseMoment,
  reviewedPackages,
  shortDigest,
  shortRunId,
  showsAttempt,
} from "./sandboxCardText";

// Friday 4 December 2026, local time.
const now = new Date(2026, 11, 4, 15, 40);

it("shows a moment from today as today and its time", () => {
  const moment = new Date(2026, 11, 4, 9, 40).toISOString();

  expect(releaseMoment(moment, now, "short")).toBe("today 09:40");
});

it("shows a moment from earlier this week by its short weekday", () => {
  const moment = new Date(2026, 11, 3, 15, 52).toISOString();

  expect(releaseMoment(moment, now, "short")).toBe("Thu 15:52");
});

it("spells the weekday out in the long style", () => {
  const moment = new Date(2026, 11, 3, 15, 52).toISOString();

  expect(releaseMoment(moment, now, "long")).toBe("Thursday 15:52");
});

it("shows a moment a week or more ago by its day and month", () => {
  const moment = new Date(2026, 10, 27, 15, 52).toISOString();

  expect(releaseMoment(moment, now, "short")).toBe("27 Nov 15:52");
  expect(releaseMoment(moment, now, "long")).toBe("27 Nov 15:52");
});

it("shortens a digest to its first four and last three characters", () => {
  const digest = "sha256:cd34" + "0".repeat(57) + "a81";

  expect(shortDigest(digest)).toBe("sha256:cd34…a81");
});

it("shortens a run ID to its first eight characters", () => {
  expect(shortRunId("3f9c2a1b-7d4e-4c1a-9b2f-5e6d7c8b9a01")).toBe("3f9c2a1b");
});

it("names each package under review with its version", () => {
  const packages = [
    { module: "acme.expenses", version: "0.1.1" },
    { module: "acme.fleet", version: "2.0.0" },
  ];

  expect(reviewedPackages(packages, "0.9.2")).toBe("acme.expenses 0.1.1, acme.fleet 2.0.0");
});

it("names the release when nothing but the release is under review", () => {
  expect(reviewedPackages([], "0.9.2")).toBe("0.9.2");
});

it("hides the release status of the release live runs", () => {
  const attempt = { id: "release", phase: "RELEASED" };

  expect(showsAttempt(attempt, { id: "release" })).toBe(false);
});

it("shows the release status of a release that isn't live", () => {
  const attempt = { id: "newer-release", phase: "RELEASED" };

  expect(showsAttempt(attempt, { id: "release" })).toBe(true);
});

it("leaves the release live runs out of the approved builds", () => {
  const edges = [{ node: { id: "first" } }, { node: { id: "released" } }];

  expect(listedApprovals(edges, { approval: { id: "released" } })).toEqual([
    { node: { id: "first" } },
  ]);
});

it("lists every approved build when nothing was released", () => {
  const edges = [{ node: { id: "first" } }, { node: { id: "second" } }];

  expect(listedApprovals(edges, null)).toEqual(edges);
});

it("names the viewer as you when they approved the build", () => {
  expect(approverName({ approvedBy: "Avery Abbott", approvedByViewer: true })).toBe("you");
});

it("names the approver when someone else approved the build", () => {
  expect(approverName({ approvedBy: "Avery Abbott", approvedByViewer: false })).toBe(
    "Avery Abbott",
  );
});
