import { ApplicationError } from "@getbroccoli/sdk";
import { addDays, parseCalendarDate } from "@getbroccoli/sdk/dates";
import { describe, expect, it } from "vitest";

import {
  canUndoFromList,
  paidToSnapshot,
  parsePaidOn,
  parseReason,
  parseReference,
} from "./payment";

const TODAY = parseCalendarDate("2026-12-18")!;

describe("paidToSnapshot", () => {
  it("keeps the sort code and the last four digits", () => {
    expect(paidToSnapshot("201575", "31261234")).toBe("20-15-75 ••••1234");
  });
});

describe("parsePaidOn", () => {
  it("accepts today and a past day", () => {
    expect(parsePaidOn("2026-12-18", TODAY)).toBe(TODAY);
    expect(parsePaidOn("2026-12-01", TODAY)).toBe(parseCalendarDate("2026-12-01"));
  });

  it("refuses a day the calendar or Postgres does not have", () => {
    for (const day of ["2026-02-30", "0000-01-01"]) {
      expect(refusal(() => parsePaidOn(day, TODAY))).toEqual([{ field: "paidOn", code: "date" }]);
    }
  });

  it("refuses a future day", () => {
    expect(refusal(() => parsePaidOn("2026-12-19", TODAY))).toEqual([
      { field: "paidOn", code: "future" },
    ]);
  });
});

describe("parseReference", () => {
  it("trims a reference and treats a blank one as none", () => {
    expect(parseReference("  ACME-EXP-16DEC  ")).toBe("ACME-EXP-16DEC");
    expect(parseReference("   ")).toBeNull();
    expect(parseReference(null)).toBeNull();
  });

  it("refuses a reference longer than 35 characters", () => {
    expect(parseReference("a".repeat(35))).toHaveLength(35);
    expect(refusal(() => parseReference("a".repeat(36)))).toEqual([
      { field: "reference", code: "too_long" },
    ]);
  });
});

describe("parseReason", () => {
  it("trims a reason and refuses a blank or a very long one", () => {
    expect(parseReason("  Transfer bounced  ")).toBe("Transfer bounced");
    expect(refusal(() => parseReason("  "))).toEqual([{ field: "reason", code: "required" }]);
    expect(refusal(() => parseReason("a".repeat(501)))).toEqual([
      { field: "reason", code: "too_long" },
    ]);
  });
});

/** The field errors a refusal carries. */
function refusal(run: () => void) {
  try {
    run();
  } catch (error) {
    if (error instanceof ApplicationError) return error.fieldErrors;
    throw error;
  }
  throw new Error("expected a refusal");
}

describe("canUndoFromList", () => {
  it("is true for a payment today and one paid 30 days ago", () => {
    expect(canUndoFromList(TODAY, TODAY)).toBe(true);
    expect(canUndoFromList(addDays(TODAY, -30), TODAY)).toBe(true);
  });

  it("is false for a payment 31 days ago", () => {
    expect(canUndoFromList(addDays(TODAY, -31), TODAY)).toBe(false);
  });
});
