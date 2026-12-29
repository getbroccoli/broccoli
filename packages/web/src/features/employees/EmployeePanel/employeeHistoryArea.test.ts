import { expect, it } from "vitest";

import { historyAreaOf } from "./employeeHistoryArea";
import { personHistoryParts } from "./moduleParts";

it.each(["terms", "workingPattern", "workingWeek"])(
  "classifies a line changing %s as Employment terms",
  (field) => {
    const area = historyAreaOf(["firstName", field]);

    expect(area).toBe("EMPLOYMENT_TERMS");
  },
);

it("classifies a line changing only other fields as Details", () => {
  const area = historyAreaOf(["firstName", "startDate", "endDate", "leaveRules", "termsExtra"]);

  expect(area).toBe("DETAILS");
});

it("keeps custom fields from a time off module in Details and its leave rules in Employment terms", () => {
  personHistoryParts.add("example", { fields: ["timeOff.*"], changedAs: () => null });

  expect(historyAreaOf(["fields.timeOff.note"])).toBe("DETAILS");
  expect(historyAreaOf(["timeOff.annualLeave"])).toBe("EMPLOYMENT_TERMS");
});
