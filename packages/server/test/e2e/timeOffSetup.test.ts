import { expect, test } from "#test/support";

test("the setup holder can read time off choices and ask for a location's calendar", async ({
  env,
  fakeDecisions,
}) => {
  fakeDecisions.answer({ location_1: "scotland" });
  await env.restart({ decisionsUrl: fakeDecisions.url, openRouterKey: "test-model-key" });
  const browser = await env.startSetupAtImport();
  await env.seed.aiSource("openrouter");

  const response = await browser.graphql(`query {
    timeOffSetup {
      annualLeavePolicies { key name daysForFiveDayWeek bankHolidaysOnTop }
    }
    locationCalendarSuggestions(locationNames: ["Glasgow"]) { locationName bankHolidayCalendar unsure }
  }`);

  expect(response.status).toBe(200);
  const body = (await response.json()) as {
    data: {
      timeOffSetup: {
        annualLeavePolicies: {
          key: string;
          name: string;
          daysForFiveDayWeek: number;
          bankHolidaysOnTop: boolean;
        }[];
      };
    };
  };
  expect(body).not.toHaveProperty("errors");
  expect(body.data.timeOffSetup.annualLeavePolicies).toEqual([
    {
      key: "UK_20_DAYS_PLUS_BANK_HOLIDAYS",
      name: "20 days plus bank holidays",
      daysForFiveDayWeek: 20,
      bankHolidaysOnTop: true,
    },
    {
      key: "UK_25_DAYS_PLUS_BANK_HOLIDAYS",
      name: "25 days plus bank holidays",
      daysForFiveDayWeek: 25,
      bankHolidaysOnTop: true,
    },
    {
      key: "UK_STATUTORY_MINIMUM",
      name: "UK statutory minimum",
      daysForFiveDayWeek: 28,
      bankHolidaysOnTop: false,
    },
  ]);
  expect(body).toMatchObject({
    data: {
      locationCalendarSuggestions: [
        { locationName: "Glasgow", bankHolidayCalendar: "GB-SCT", unsure: false },
      ],
    },
  });
});
