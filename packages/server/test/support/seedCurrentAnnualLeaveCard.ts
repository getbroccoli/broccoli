import { todayInLondon } from "@getbroccoli/sdk/dates";

import {
  connectDatabase,
  createLogger,
  OWNER,
  type TestEnv,
  testTransactor,
} from "@getbroccoli/api/testing";
import { giveTermsPolicies, timeOffService } from "@getbroccoli/module-time-off/testing";
/** A statutory Annual leave card for the year the end-to-end server is serving. */
export async function seedCurrentAnnualLeaveCard(
  env: TestEnv,
  person: { firstName?: string } = {},
) {
  const employee = await env.seed.employee({ startDate: "2025-01-01", ...person });
  const database = connectDatabase(env.db.url, createLogger("silent"));
  try {
    const today = todayInLondon();
    await giveTermsPolicies(database.orm, testTransactor(database.orm), {
      termsId: await env.seed.defaultTermsId(),
      policies: [{ key: "uk_statutory_minimum" }],
      today,
    });
    const cards = await timeOffService(database.orm, { today }).readTimeOffTypes(OWNER, {
      employeeIds: [employee.id],
    });
    const card = cards.get(employee.id)![0]!;
    return {
      employeeId: employee.id,
      allowanceId: card.allowanceId!,
      entitlement: card.entitlement!,
      remaining: card.remaining!,
    };
  } finally {
    await database.close();
  }
}
