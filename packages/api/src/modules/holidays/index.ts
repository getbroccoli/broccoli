import { readFileSync } from "node:fs";
import { readSdl } from "@getbroccoli/sdk/graphql";

import type { BuiltInModuleManifest } from "../../core/moduleManifest";
import type { HolidayService } from "./app";
import { createResolvers } from "./graphql";

// Public values.
export { createHolidayService } from "./app";
export { holidayCalendarName, parseHolidayCalendar } from "./domain";

/** Every country's and region's public holidays, which other modules read to count working days. */
export function holidaysModule(holidays: HolidayService): BuiltInModuleManifest {
  return {
    name: "holidays",
    typeDefs: readSdl(import.meta.url, "./graphql/schema.graphql", readFileSync),
    resolvers: createResolvers(holidays),
  };
}
