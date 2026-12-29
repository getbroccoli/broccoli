import { describe, expect, it } from "vitest";

import { employeeHistoryDescription } from "./employeeDescription";

const DELETED_KEY = "custom.3bb14bac-74db-4b1d-8298-ec9915a46dc7";

const formatProfiles = (
  value: string,
  profiles: Parameters<typeof employeeHistoryDescription>[1],
) =>
  employeeHistoryDescription([], profiles)
    .fields.find(({ key }) => key === "permissionProfiles")
    ?.format?.(value);

describe("employeeHistoryDescription", () => {
  it("shows the end date as a calendar day in history", () => {
    const { fields } = employeeHistoryDescription([], []);
    const endDate = fields.find(({ key }) => key === "endDate");

    expect(endDate?.format?.("2027-06-30")).toBe("30 Jun 2027");
  });

  it("shows a deleted custom profile as deleted, not by its key", () => {
    expect(formatProfiles(`EMPLOYEE, ${DELETED_KEY}`, [])).toBe("Employee, Deleted profile");
  });

  it("does not call a custom profile deleted before the profiles load", () => {
    expect(formatProfiles(DELETED_KEY, undefined)).toBe(DELETED_KEY);
  });
});
