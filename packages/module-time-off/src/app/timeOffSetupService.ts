import Big from "big.js";
import type { Logger } from "@getbroccoli/sdk";
import type { SecurityContext } from "@getbroccoli/sdk/security";
import type { BankHolidayCalendar } from "@getbroccoli/sdk/bankHolidays";
import { type Decisions, DecisionsError } from "@getbroccoli/sdk/ai";

import {
  STANDARD_LEAVE_POLICIES,
  STANDARD_LEAVE_POLICY_KEYS,
  type StandardLeavePolicyKey,
  yearlyDays,
} from "../domain";

/** The choices of the Company defaults page, and the model's suggestion for each location. Admins only. */
export interface TimeOffSetupService {
  readTimeOffSetup: (ctx: SecurityContext) => TimeOffSetup;
  /**
   * Asks the model, with the location names only, whose public holidays apply at each location, in
   * the order given; it knows the UK's nations and Germany's states. Never fails: without an answer
   * a location is England and Wales, unsure.
   */
  suggestLocationCalendars: (
    ctx: SecurityContext,
    input: { locationNames: readonly string[] },
  ) => Promise<LocationCalendarSuggestion[]>;
}

/** What the Company defaults page offers. */
export interface TimeOffSetup {
  /** The standard Annual leave policies, most common first. */
  annualLeavePolicies: {
    key: StandardLeavePolicyKey;
    name: string;
    daysForFiveDayWeek: number;
    bankHolidaysOnTop: boolean;
  }[];
}

/** The model's guess of whose public holidays apply at a location; unsure ones fall back to England and Wales. */
export interface LocationCalendarSuggestion {
  locationName: string;
  bankHolidayCalendar: BankHolidayCalendar;
  unsure: boolean;
}

export function createTimeOffSetupService({
  logger,
  decisions,
}: {
  logger: Logger;
  decisions: Decisions;
}): TimeOffSetupService {
  return {
    readTimeOffSetup(ctx) {
      ctx.requireSetupAccess("MANAGE_WORKSPACE");
      return {
        annualLeavePolicies: STANDARD_LEAVE_POLICY_KEYS.map((key) => {
          const { name, rules, bankHolidays } = STANDARD_LEAVE_POLICIES[key];
          return {
            key,
            name,
            daysForFiveDayWeek: yearlyDays(
              // Every Annual leave policy has one.
              rules.find((rule) => rule.kind === "yearly_entitlement")!,
              Big(5),
            ).toNumber(),
            bankHolidaysOnTop: bankHolidays === "bank_holidays_on_top_of_allowance",
          };
        }),
      };
    },

    async suggestLocationCalendars(ctx, { locationNames }) {
      ctx.requireSetupAccess("MANAGE_WORKSPACE");
      const asked = locationNames.slice(0, MAX_LOCATIONS_ASKED);
      const answers = asked.length === 0 ? [] : await askModel(decisions, logger, asked);
      const suggestions = locationNames.map((locationName, index) => {
        const calendar = PLACES.find(({ key }) => key === answers[index])?.calendar;
        return calendar
          ? { locationName, bankHolidayCalendar: calendar, unsure: false }
          : { locationName, bankHolidayCalendar: "GB-ENG", unsure: true };
      });
      logger.info(
        {
          locationCount: locationNames.length,
          unsureCount: suggestions.filter(({ unsure }) => unsure).length,
        },
        "Suggested location holiday calendars",
      );
      return suggestions;
    },
  };
}

/** One request covers a large company's offices; any beyond are left to the owner. */
const MAX_LOCATIONS_ASKED = 100;

/**
 * The places the model may answer with. Bavaria has no calendar: which one applies depends on the
 * town, so the owner chooses.
 */
const PLACES: { key: string; calendar: BankHolidayCalendar | null; description: string }[] = [
  {
    key: "england_and_wales",
    calendar: "GB-ENG",
    description: "A place in England or Wales, such as Manchester office or Swansea site.",
  },
  {
    key: "scotland",
    calendar: "GB-SCT",
    description: "A place in Scotland, such as Dundee office or Inverness site.",
  },
  {
    key: "northern_ireland",
    calendar: "GB-NIR",
    description:
      "A place in Northern Ireland (United Kingdom), such as Newry office or Lisburn site.",
  },
  germanState("DE-BW", "Baden-Württemberg"),
  { ...germanState("DE-BY", "Bavaria"), calendar: null },
  germanState("DE-BE", "Berlin"),
  germanState("DE-BB", "Brandenburg"),
  germanState("DE-HB", "Bremen"),
  germanState("DE-HH", "Hamburg"),
  germanState("DE-HE", "Hesse"),
  germanState("DE-NI", "Lower Saxony"),
  germanState("DE-MV", "Mecklenburg-Western Pomerania"),
  germanState("DE-NW", "North Rhine-Westphalia"),
  germanState("DE-RP", "Rhineland-Palatinate"),
  germanState("DE-SL", "Saarland"),
  germanState("DE-SN", "Saxony"),
  germanState("DE-ST", "Saxony-Anhalt"),
  germanState("DE-SH", "Schleswig-Holstein"),
  germanState("DE-TH", "Thuringia"),
];

const PLACE_OPTIONS = {
  ...Object.fromEntries(PLACES.map(({ key, description }) => [key, description])),
  another_country_or_unclear:
    "A place outside the United Kingdom and Germany, or no place at all, such as Remote or Head office.",
};

function germanState(calendar: BankHolidayCalendar, name: string) {
  const key = `germany_${name.toLowerCase().replace("ü", "ue").replaceAll(/[ -]/g, "_")}`;
  return { key, calendar, description: `A place in the German state of ${name}.` };
}

/** The model's choice per location, null where it gave none; all null when it could not answer. */
async function askModel(
  decisions: Decisions,
  logger: Logger,
  locationNames: readonly string[],
): Promise<(string | null)[]> {
  // A key for each location, since the model miscounts in a list and answers for the next one.
  const locations = Object.fromEntries(
    locationNames.map((name, index) => [`location_${index + 1}`, name]),
  );
  const keys = Object.keys(locations);
  const questions = Object.fromEntries(
    keys.map((key) => [
      key,
      {
        instructions:
          `\`${key}\` is where some of a company's people work. ` +
          "Its name may add a word such as office, site or HQ to a town or city; the town or city " +
          "decides. Which UK nation or German state is it in? When places share the name, take the " +
          "best known one.",
        options: PLACE_OPTIONS,
      },
    ]),
  );
  try {
    // Place names identify no one, so they leave as they are; nothing else is sent.
    const answers = await decisions.decide(locations, questions, { unmaskedKeys: keys });
    return keys.map((key) => answers[key]?.choice ?? null);
  } catch (error) {
    if (!(error instanceof DecisionsError)) {
      throw error;
    }
    logger.warn(
      { locationCount: locationNames.length, retryable: error.retryable, reason: error.reason },
      "Location holiday calendars not suggested",
    );
    return locationNames.map(() => null);
  }
}
