import { expect, it } from "vitest";

import { grantsOf, isCovered, ticksOf, type Ticks } from "./profileGrid";

it("Everyone View covers Direct reports and All reports View but not Direct reports Edit", () => {
  const ticks: Ticks = { all: ["read"] };

  expect(isCovered(ticks, "direct_reports", "read")).toBe(true);
  expect(isCovered(ticks, "all_reports", "read")).toBe(true);
  expect(isCovered(ticks, "direct_reports", "update")).toBe(false);
});

it("All reports Edit covers Direct reports Edit", () => {
  expect(isCovered({ all_reports: ["update"] }, "direct_reports", "update")).toBe(true);
});

it("a row never covers itself", () => {
  expect(isCovered({ all: ["read"] }, "all", "read")).toBe(false);
  expect(isCovered({ all_reports: ["read"] }, "all_reports", "read")).toBe(false);
});

it("does not save a tick a wider row covers", () => {
  expect(grantsOf("employee", { all: ["read"], direct_reports: ["read"] })).toEqual([
    { object: "employee", actions: ["read"], scope: "all" },
  ]);
});

it("saves the Done-when grid as read on all and update and delete on direct reports", () => {
  const grants = grantsOf("employee", {
    all: ["read"],
    direct_reports: ["read", "update", "delete"],
  });

  expect(grants).toHaveLength(3);
  expect(grants).toEqual(
    expect.arrayContaining([
      { object: "employee", actions: ["read"], scope: "all" },
      { object: "employee", actions: ["update"], scope: "direct_reports", fields: "*" },
      { object: "employee", actions: ["delete"], scope: "direct_reports" },
    ]),
  );
});

it("round-trips an uncovered grid through grantsOf and ticksOf", () => {
  const ticks: Ticks = {
    self: ["read", "create"],
    direct_reports: ["update", "delete"],
    all_reports: ["act_as"],
  };
  const grants = grantsOf("employee", ticks).map((grant) => ({ ...grant, key: "draft" }));
  const roundTripped = ticksOf("employee", grants);

  expect([...(roundTripped.self ?? [])].sort()).toEqual(["create", "read"]);
  expect([...(roundTripped.direct_reports ?? [])].sort()).toEqual(["delete", "update"]);
  expect([...(roundTripped.all_reports ?? [])].sort()).toEqual(["act_as"]);
  expect(roundTripped.managers).toBeUndefined();
  expect(roundTripped.all).toBeUndefined();
});
