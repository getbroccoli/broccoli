import { expect, it } from "vitest";

import { parseBankHolidayCalendar } from "./bankHolidayCalendar";

it.each(["GB-ENG", "DE", "DE-BY-AUGSBURG", "FR-6AE"])("accepts the code %s", (code) => {
  expect(parseBankHolidayCalendar(code)).toBe(code);
});

it.each([
  ["england_and_wales", "GB-ENG"],
  ["SCOTLAND", "GB-SCT"],
  ["northern_ireland", "GB-NIR"],
])("reads the earlier name %s as %s", (name, code) => {
  expect(parseBankHolidayCalendar(name)).toBe(code);
});

it.each(["", "Germany", "de-by", "DE-", "constructor"])("refuses %j", (value) => {
  expect(() => parseBankHolidayCalendar(value, "calendar")).toThrow(
    expect.objectContaining({ fieldErrors: [{ field: "calendar", code: "invalid" }] }) as Error,
  );
});
