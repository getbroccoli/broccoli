import { expect, it } from "vitest";

import { releaseMoment, reviewedPackages, shortDigest } from "./sandboxCardText";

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
