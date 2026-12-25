import type { Orm, Transact } from "@getbroccoli/sdk/db";

import {
  ADMIN,
  calendarDate,
  expect,
  OWNER,
  registeredProfiles,
  seedOwnWeek,
  seedTermsWeek,
  test,
  workingPatternService,
} from "#test/support";
import { createLogger } from "../../../../core/logger";
import { createTermsPublishService } from "./termsPublishService";

test("publishing terms with no parts publishes their working week", async ({
  orm,
  seed,
  transact,
}) => {
  const termsId = await seed.terms();
  const draft = await workingPatternService(orm).saveWorkingPattern(OWNER, {
    termsId,
    minutes: [480, 480, 480, 480, 0, 0, 0],
    bankHolidayCalendar: "scotland",
  });
  const publisher = publisherWithoutParts(orm, transact);

  const terms = await publisher.publishTerms(OWNER, {
    termsId,
    versions: [draft],
    startDate: "2026-06-01",
    owners: [{ termsId }],
  });

  expect(terms).toMatchObject({
    workingWeek: [
      {
        startDate: "2026-06-01",
        version: {
          id: draft.id,
          minutes: draft.minutes,
          bankHolidayCalendar: "scotland",
          status: "published",
        },
      },
    ],
    unpublishedWorkingWeek: null,
  });
  expect(await publisher.readTermsWithUnpublishedParts(ADMIN, [termsId])).toEqual(new Set());
});

test("publish suggestions with no parts name the owners the working week reaches", async ({
  orm,
  seed,
  transact,
}) => {
  const termsId = await seed.terms("Warehouse");
  const { versionId } = await seedTermsWeek(orm, { termsId, startDate: "2026-01-01" });
  const person = await seed.employee({
    firstName: "Amy",
    lastName: "Able",
    startDate: "2025-01-01",
  });
  await seedOwnWeek(orm, { employeeId: person.id, versionId, startDate: "2026-01-01" });
  const draft = await workingPatternService(orm).saveWorkingPattern(OWNER, {
    termsId,
    minutes: [420, 420, 420, 420, 0, 0, 0],
    bankHolidayCalendar: "scotland",
  });

  const suggestions = await publisherWithoutParts(orm, transact).readPublishSuggestions(ADMIN, {
    termsId,
    from: "2026-06-01",
  });

  expect(suggestions.owners).toMatchObject([
    { owner: { termsId }, name: "Warehouse", versionIds: [draft.id], reached: [] },
    {
      owner: { employeeId: person.id },
      name: "Amy Able",
      versionIds: [draft.id],
      reached: [{ id: person.id }],
    },
  ]);
});

function publisherWithoutParts(orm: Orm, transact: Transact) {
  return createTermsPublishService({
    orm,
    transact,
    termsParts: [],
    profiles: registeredProfiles(),
    logger: createLogger("silent"),
    today: () => calendarDate("2026-06-01"),
  });
}
