import {
  EMPLOYEE,
  expect,
  timeOffSetupService,
  SETUP_HOLDER,
  test,
  type Answers,
  type Decisions,
  DecisionsError,
} from "#test/support";

test("suggests confident calendars in the order the locations were given", async ({ orm }) => {
  const decisions = scriptedDecisions(["scotland", "germany_berlin", "northern_ireland"]);

  const suggestions = await timeOffSetupService(orm, decisions).suggestLocationCalendars(
    SETUP_HOLDER,
    { locationNames: ["Glasgow", "Kreuzberg", "Belfast"] },
  );

  expect(suggestions).toEqual([
    { locationName: "Glasgow", bankHolidayCalendar: "GB-SCT", unsure: false },
    { locationName: "Kreuzberg", bankHolidayCalendar: "DE-BE", unsure: false },
    { locationName: "Belfast", bankHolidayCalendar: "GB-NIR", unsure: false },
  ]);
});

test("uses unsure England and Wales for low-confidence, unclear and Bavarian answers", async ({
  orm,
}) => {
  const decisions = scriptedDecisions([null, "another_country_or_unclear", "germany_bavaria"]);

  const suggestions = await timeOffSetupService(orm, decisions).suggestLocationCalendars(
    SETUP_HOLDER,
    { locationNames: ["Remote", "Paris", "Munich"] },
  );

  expect(suggestions).toEqual([
    { locationName: "Remote", bankHolidayCalendar: "GB-ENG", unsure: true },
    { locationName: "Paris", bankHolidayCalendar: "GB-ENG", unsure: true },
    { locationName: "Munich", bankHolidayCalendar: "GB-ENG", unsure: true },
  ]);
});

test.for([
  new DecisionsError("The model could not be reached", true),
  new DecisionsError("No OpenRouter key", false),
  new DecisionsError("The external agent is selected", false),
])("returns every location as unsure after a decision refusal: %s", async (error, { orm }) => {
  const decisions: Decisions = { decide: () => Promise.reject(error) };

  const suggestions = await timeOffSetupService(orm, decisions).suggestLocationCalendars(
    SETUP_HOLDER,
    { locationNames: ["Glasgow", "Leeds"] },
  );

  expect(suggestions).toEqual([
    { locationName: "Glasgow", bankHolidayCalendar: "GB-ENG", unsure: true },
    { locationName: "Leeds", bankHolidayCalendar: "GB-ENG", unsure: true },
  ]);
});

test("asks once with only unmasked location names and positional question ids", async ({ orm }) => {
  const decisions = scriptedDecisions(["scotland", "england_and_wales"]);

  await timeOffSetupService(orm, decisions).suggestLocationCalendars(SETUP_HOLDER, {
    locationNames: ["Glasgow", "Leeds"],
  });

  expect(decisions.requests).toHaveLength(1);
  const [state, questions, options] = decisions.requests[0]!;
  expect(state).toEqual({ location_1: "Glasgow", location_2: "Leeds" });
  expect(options).toEqual({ unmaskedKeys: ["location_1", "location_2"] });
  expect(Object.keys(questions)).toEqual(["location_1", "location_2"]);
  for (const { options } of Object.values(questions)) {
    const german = Object.keys(options).filter((key) => key.startsWith("germany_"));
    expect(german).toHaveLength(16);
    expect(german).toContain("germany_baden_wuerttemberg");
    expect(Object.keys(options).filter((key) => !german.includes(key))).toEqual([
      "england_and_wales",
      "scotland",
      "northern_ireland",
      "another_country_or_unclear",
    ]);
  }
});

test("an empty location list needs no decision request", async ({ orm }) => {
  const decisions = scriptedDecisions([]);

  expect(
    await timeOffSetupService(orm, decisions).suggestLocationCalendars(SETUP_HOLDER, {
      locationNames: [],
    }),
  ).toEqual([]);
  expect(decisions.requests).toEqual([]);
});

test("asks for only the first hundred locations and marks the rest unsure", async ({ orm }) => {
  const locationNames = Array.from({ length: 102 }, (_, index) => `Office ${index + 1}`);
  const decisions = scriptedDecisions(Array.from({ length: 100 }, () => "scotland"));

  const suggestions = await timeOffSetupService(orm, decisions).suggestLocationCalendars(
    SETUP_HOLDER,
    { locationNames },
  );

  expect(decisions.requests).toHaveLength(1);
  expect(Object.values(decisions.requests[0]![0])).toEqual(locationNames.slice(0, 100));
  expect(Object.keys(decisions.requests[0]![1])).toHaveLength(100);
  expect(suggestions).toEqual(
    locationNames.map((locationName, index) => ({
      locationName,
      bankHolidayCalendar: index < 100 ? "GB-SCT" : "GB-ENG",
      unsure: index >= 100,
    })),
  );
});

test("refuses an employee before asking for suggestions", async ({ orm }) => {
  const decisions = scriptedDecisions(["scotland"]);

  await expect(
    timeOffSetupService(orm, decisions).suggestLocationCalendars(EMPLOYEE, {
      locationNames: ["Glasgow"],
    }),
  ).rejects.toMatchObject({ code: "FORBIDDEN" });
  expect(decisions.requests).toEqual([]);
});

function scriptedDecisions(
  choices: (string | null)[],
): Decisions & { requests: Parameters<Decisions["decide"]>[] } {
  const requests: Parameters<Decisions["decide"]>[] = [];
  return {
    requests,
    decide: (state, questions, options) => {
      requests.push([state, questions, options]);
      return Promise.resolve(
        Object.fromEntries(
          Object.keys(questions).map((id, index) => [
            id,
            choices[index] == null ? null : { choice: choices[index], confidence: 0.95 },
          ]),
        ) as Answers<typeof questions>,
      );
    },
  };
}
