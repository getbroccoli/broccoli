import { moneyAmountText } from "@getbroccoli/sdk/money";
import type { RecordExportContent } from "@getbroccoli/sdk/records";

import { sum } from "../sum";
import { type ExportClaim, personName } from "./exportClaim";
import { missingValue, onTheirPeoplePage } from "./exportProblems";

/**
 * What payroll adds to each person's pay, for BrightPay's additions import. BrightPay publishes no
 * values for its tax columns, so the file leaves them out and names the part to tax instead.
 */
export function brightPayAdditions(
  claims: readonly ExportClaim[],
  payrollNumbers: ReadonlyMap<string, string>,
): RecordExportContent {
  const byPerson = [...Map.groupBy(claims, ({ person }) => person.id).values()];
  return {
    rows: byPerson.map((own) => {
      const { person, lines } = { person: own[0]!.person, lines: own.flatMap((c) => c.lines) };
      const taxable = sum(lines.map(({ taxableMinor }) => taxableMinor));
      const pays = sum(lines.map(({ amountMinor }) => amountMinor));
      return {
        "Employee first name": person.firstName,
        "Employee surname": person.lastName,
        "Employee works number": payrollNumbers.get(person.id) ?? null,
        ...addition(1, "Expenses", pays - taxable),
        ...addition(2, "Expenses above HMRC rates, taxable", taxable),
      };
    }),
    problems: missingValue(
      byPerson.flatMap(([claim]) =>
        payrollNumbers.has(claim!.person.id) ? [] : [personName(claim!.person)],
      ),
      "payroll number you can see",
      onTheirPeoplePage,
    ),
  };
}

/** One addition's columns, empty when it adds nothing. */
function addition(position: 1 | 2, description: string, minor: bigint) {
  const adds = minor > 0n;
  return {
    [`Addition ${position} - Description`]: adds ? description : "",
    [`Addition ${position} - Amount`]: adds ? moneyAmountText({ minor, currency: "GBP" }) : "",
  };
}
