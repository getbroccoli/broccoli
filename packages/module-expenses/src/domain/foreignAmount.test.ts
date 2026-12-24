import { describe, expect, it } from "vitest";

import {
  cardRate,
  convertMinor,
  differsFromReference,
  isUsableRate,
  shareCharged,
} from "./foreignAmount";

describe("convertMinor", () => {
  it("converts 50 euros at the ECB rate to pence", () => {
    expect(convertMinor(5000n, "0.8624000000", 2, 2)).toBe(4312n);
  });

  it("converts 150 euros at the ECB rate to pence", () => {
    expect(convertMinor(15000n, "0.8624000000", 2, 2)).toBe(12936n);
  });

  it("rounds 30 euros at the ECB rate half up to pence", () => {
    expect(convertMinor(3000n, "0.8624000000", 2, 2)).toBe(2587n);
  });

  it("multiplies a zero-decimal currency by 100 for pence scale", () => {
    expect(convertMinor(1500n, "0.0050000000", 0, 2)).toBe(750n);
  });

  it("rounds half up", () => {
    expect(convertMinor(1n, "0.5000000000", 2, 2)).toBe(1n);
  });
});

describe("shareCharged", () => {
  it("gives the penny left over to the largest line and rounds the others alone", () => {
    expect(shareCharged(1000n, [401n, 400n, 400n])).toEqual([334n, 333n, 333n]);
  });

  it("pays a tiny line at least a penny, out of the largest line", () => {
    expect(shareCharged(300n, [1000n, 1n, 1n])).toEqual([298n, 1n, 1n]);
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

describe("cardRate", () => {
  it("divides the card charge by the foreign amount to 10 places", () => {
    expect(cardRate(16074n, 18000n, 2, 2)).toBe("0.8930000000");
  });

  it("keeps trailing zeros on a card rate", () => {
    expect(cardRate(4000n, 5000n, 2, 2)).toBe("0.8000000000");
  });
});

describe("differsFromReference", () => {
  it("flags a card rate more than the tolerance from the reference", () => {
    expect(differsFromReference("0.8930000000", "0.8624000000", 2)).toBe(true);
  });

  it("does not flag a card rate within the tolerance", () => {
    expect(differsFromReference("0.8930000000", "0.8624000000", 5)).toBe(false);
  });

  it("does not flag an equal rate with no tolerance", () => {
    expect(differsFromReference("0.8624000000", "0.8624000000", 0)).toBe(false);
  });
});

it.each([
  ["0.0000000001", true],
  ["9999999999.9999999999", true],
  ["0.0000000000", false],
  ["10000000000.0000000000", false],
])("a rate of %s can be used: %s", (rate, usable) => {
  expect(isUsableRate(rate)).toBe(usable);
});
