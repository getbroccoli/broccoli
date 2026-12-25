import { describe, expect, it } from "vitest";

import { shareCharged, tenPlaces } from "./foreignAmount";

describe("shareCharged", () => {
  it.each([
    { split: "one line", charged: 999n, foreign: [1234n], shares: [999n] },
    { split: "an even split", charged: 1000n, foreign: [500n, 500n], shares: [500n, 500n] },
    { split: "a tie, first line", charged: 1001n, foreign: [1n, 1n], shares: [500n, 501n] },
    {
      split: "a penny over",
      charged: 1000n,
      foreign: [401n, 400n, 400n],
      shares: [334n, 333n, 333n],
    },
    { split: "tiny lines", charged: 300n, foreign: [1000n, 1n, 1n], shares: [298n, 1n, 1n] },
  ])("shares $split", ({ charged, foreign, shares }) => {
    expect(shareCharged(charged, foreign)).toEqual(shares);
  });

  it("adds up to the charge and pays every one of 50 lines", () => {
    const foreign = [90_000n, ...Array.from({ length: 49 }, (_, index) => BigInt(1 + (index % 7)))];
    for (const charged of [50n, 75n, 99n, 1_000n, 77_777n]) {
      const shares = shareCharged(charged, foreign);
      expect(shares.reduce((sum, share) => sum + share, 0n)).toBe(charged);
      expect(shares.every((share) => share > 0n)).toBe(true);
    }
  });
});

it.each([
  ["1", "1.0000000000"],
  ["0.86", "0.8600000000"],
  ["0.0000000001", "0.0000000001"],
])("stores a rate of %s as %s", (rate, stored) => {
  expect(tenPlaces(rate)).toBe(stored);
});
