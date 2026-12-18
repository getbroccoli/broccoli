import { describe, expect, it } from "vitest";

import { cardRate, convertMinor, differsFromReference } from "./foreignAmount";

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
