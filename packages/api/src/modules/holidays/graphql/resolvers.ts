import type { Resolvers } from "../../../core/graphql";
import type { HolidayService } from "../app";

export function createResolvers(holidays: HolidayService): Resolvers {
  return {
    Query: {
      holidayCountries: (_parent, _args, context) => holidays.listCountries(context.getActor()),
      publicHolidays: (_parent, { calendar, year }, context) =>
        holidays.readYear(context.getActor(), { calendar, year }),
    },
  };
}
