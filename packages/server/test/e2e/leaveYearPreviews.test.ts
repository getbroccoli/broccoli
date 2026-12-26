import { todayInLondon } from "@getbroccoli/sdk/dates";

import { type Browser, expect, seedCurrentAnnualLeaveCard, test } from "#test/support";

const NEXT_YEAR = Number(todayInLondon().slice(0, 4)) + 1;

test("the owner sees a person's balances around own rules before setting them", async ({ env }) => {
  const { browser } = await env.signInAsOwner();
  const { employeeId } = await seedCurrentAnnualLeaveCard(env);

  const response = await browser.graphql(
    `query($input: TimeOffOwnRulesSetInput!) { ownRulesPreview(input: $input) {
      before { ...Year } after { ...Year }
    } }
    fragment Year on LeaveYearBalance { timeOffType { name } periodStart entitlement }`,
    {
      input: {
        employeeId,
        timeOffTypeId: await annualLeaveId(browser),
        startDate: `${NEXT_YEAR}-01-01`,
        rules: {
          balance: "BALANCE_FROM_ALLOWANCE",
          entitlementDays: 35,
          bankHolidays: "BANK_HOLIDAYS_INCLUDED_IN_ALLOWANCE",
        },
      },
    },
  );

  const nextYear = { timeOffType: { name: "Annual leave" }, periodStart: `${NEXT_YEAR}-01-01` };
  expect(await response.json()).toEqual({
    data: {
      ownRulesPreview: {
        before: expect.arrayContaining([{ ...nextYear, entitlement: 28 }]) as unknown,
        after: expect.arrayContaining([{ ...nextYear, entitlement: 35 }]) as unknown,
      },
    },
  });
});

test("a terms change preview shows the balances the person has and would lose", async ({ env }) => {
  const { browser } = await env.signInAsOwner();
  const { employeeId } = await seedCurrentAnnualLeaveCard(env);
  const startDate = `${NEXT_YEAR}-01-01`;

  const response = await browser.graphql(
    `query($input: EmployeeTermsChangeInput!, $from: Date!) { termsChangePreview(input: $input) { moves {
      currentTerms { leaveYears(from: $from) { ...Year } }
      employmentTerms { leaveYears(from: $from) { ...Year } }
    } } }
    fragment Year on LeaveYearBalance { periodStart entitlement }`,
    {
      input: { employeeIds: [employeeId], termsId: await env.seed.terms("No leave"), startDate },
      from: startDate,
    },
  );

  const nextYear = { periodStart: startDate, entitlement: 28 };
  expect(await response.json()).toMatchObject({
    data: {
      termsChangePreview: {
        moves: [
          {
            currentTerms: { leaveYears: expect.arrayContaining([nextYear]) as unknown },
            employmentTerms: { leaveYears: expect.not.arrayContaining([nextYear]) as unknown },
          },
        ],
      },
    },
  });
});

async function annualLeaveId(browser: Browser) {
  const response = await browser.graphql(
    `{ timeOffSettings { timeOffTypes { timeOffType { id name } } } }`,
  );
  const { data } = (await response.json()) as {
    data: { timeOffSettings: { timeOffTypes: { timeOffType: { id: string; name: string } }[] } };
  };
  return data.timeOffSettings.timeOffTypes.find(
    ({ timeOffType }) => timeOffType.name === "Annual leave",
  )!.timeOffType.id;
}
