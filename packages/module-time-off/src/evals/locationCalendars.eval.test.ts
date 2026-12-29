import { expect, timeOffSetupService, OWNER, startLiveDecisions, test } from "#test/support";

/**
 * Whose public holidays apply at each location, written by hand from the rules: a UK place is its
 * nation and a German place its state. Bavaria, where the town decides, and anything else (no
 * place, a team word, another country) are unsure on England and Wales.
 */
const LOCATIONS = [
  { locationName: "Glasgow", bankHolidayCalendar: "GB-SCT", unsure: false },
  { locationName: "Edinburgh office", bankHolidayCalendar: "GB-SCT", unsure: false },
  { locationName: "Aberdeen site", bankHolidayCalendar: "GB-SCT", unsure: false },
  { locationName: "Belfast", bankHolidayCalendar: "GB-NIR", unsure: false },
  { locationName: "Derry", bankHolidayCalendar: "GB-NIR", unsure: false },
  { locationName: "Leeds", bankHolidayCalendar: "GB-ENG", unsure: false },
  { locationName: "Cardiff", bankHolidayCalendar: "GB-ENG", unsure: false },
  { locationName: "London HQ", bankHolidayCalendar: "GB-ENG", unsure: false },
  { locationName: "Remote", bankHolidayCalendar: "GB-ENG", unsure: true },
  { locationName: "Berlin", bankHolidayCalendar: "DE-BE", unsure: false },
  { locationName: "Hamburg office", bankHolidayCalendar: "DE-HH", unsure: false },
  { locationName: "Köln", bankHolidayCalendar: "DE-NW", unsure: false },
  { locationName: "Frankfurt am Main", bankHolidayCalendar: "DE-HE", unsure: false },
  { locationName: "Stuttgart", bankHolidayCalendar: "DE-BW", unsure: false },
  { locationName: "Dresden", bankHolidayCalendar: "DE-SN", unsure: false },
  { locationName: "Munich", bankHolidayCalendar: "GB-ENG", unsure: true },
  { locationName: "Augsburg", bankHolidayCalendar: "GB-ENG", unsure: true },
  { locationName: "Paris", bankHolidayCalendar: "GB-ENG", unsure: true },
  { locationName: "Vienna", bankHolidayCalendar: "GB-ENG", unsure: true },
] as const;

test("suggests each UK location's nation and German location's state and leaves the others to the owner", async ({
  orm,
  onTestFinished,
}) => {
  const model = await startLiveDecisions();
  onTestFinished(async () => {
    console.info(`Request\n${JSON.stringify(model.requests(), null, 2)}`);
    console.info(`Model cost: $${model.cost().toFixed(5)}`);
    await model.stop();
  });

  const suggestions = await timeOffSetupService(orm, model.decisions).suggestLocationCalendars(
    OWNER,
    { locationNames: LOCATIONS.map(({ locationName }) => locationName) },
  );

  expect(suggestions).toEqual(LOCATIONS);
});
