import { mutationPayload, toEnum } from "@getbroccoli/sdk/graphql";

import type { ExpenseService } from "../app";
import type {
  ExpensesMutationsResolvers,
  QueryResolvers,
  Resolvers,
  ResolversTypes,
} from "./resolvers.gen";
import {
  journeyInput,
  perDiemInput,
  perDiemRateInput,
  perDiemSettingsInput,
  quoteInput,
  rateInput,
} from "./resolverInput";

/** The mileage and per diem queries, mutations and types, spread into the module's resolvers. */
export function travelResolvers(expenses: ExpenseService): {
  Query: QueryResolvers;
  ExpensesMutations: ExpensesMutationsResolvers;
  types: Pick<
    Resolvers,
    | "MileageDistance"
    | "MileageJourney"
    | "MileageQuoteLine"
    | "MileageRate"
    | "PerDiemTrip"
    | "PerDiemQuoteLine"
    | "PerDiemQuotePart"
    | "PerDiemPlace"
    | "PerDiemSettings"
  >;
} {
  return {
    Query: {
      mileageQuote: (_parent, { input }, context) =>
        expenses.mileageQuote(context.getActor(), quoteInput(input)),
      mileageDistance: (_parent, input, context) =>
        expenses.mileageDistance(context.getActor(), input),
      mileageRates: (_parent, _args, context) => expenses.listMileageRates(context.getActor()),
      perDiemQuote: (_parent, { input, expenseId }, context) =>
        expenses.perDiemQuote(context.getActor(), { ...perDiemInput(input), expenseId }),
      perDiemRates: (_parent, { search }, context) =>
        expenses.perDiemRates(context.getActor(), search),
      perDiemSettings: (_parent, _args, context) => expenses.perDiemSettings(context.getActor()),
    },
    ExpensesMutations: {
      createMileage: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["ExpenseSavePayload"]>(
          async () => ({
            expense: await expenses.createMileage(context.getActor(), journeyInput(input)),
          }),
          ["INVALID_INPUT", "NOT_FOUND", "CONFLICT"],
        ),
      updateMileage: (_parent, { input: { id, ...input } }, context) =>
        mutationPayload<ResolversTypes["ExpenseSavePayload"]>(
          async () => ({
            expense: await expenses.updateMileage(context.getActor(), {
              ...journeyInput(input),
              expenseId: id,
            }),
          }),
          ["INVALID_INPUT", "NOT_FOUND", "CONFLICT"],
        ),
      updateMileageRates: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["MileageRatesSavePayload"]>(async () => {
          const actor = context.getActor();
          await expenses.updateMileageRates(actor, input.rates.map(rateInput));
          return { rates: await expenses.listMileageRates(actor) };
        }, ["INVALID_INPUT"]),
      createPerDiem: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["ExpenseSavePayload"]>(
          async () => ({
            expense: await expenses.createPerDiem(context.getActor(), perDiemInput(input)),
          }),
          ["INVALID_INPUT", "NOT_FOUND", "CONFLICT"],
        ),
      updatePerDiem: (_parent, { input: { id, ...input } }, context) =>
        mutationPayload<ResolversTypes["ExpenseSavePayload"]>(
          async () => ({
            expense: await expenses.updatePerDiem(context.getActor(), {
              ...perDiemInput(input),
              id,
            }),
          }),
          ["INVALID_INPUT", "NOT_FOUND", "CONFLICT"],
        ),
      savePerDiemRates: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["PerDiemRatesSavePayload"]>(async () => {
          const actor = context.getActor();
          const changes = input.rates.map(perDiemRateInput);
          await expenses.savePerDiemRates(actor, changes);
          // Stored ids are lowercase; an uppercase id in the input still names its row.
          const changed = new Set(changes.map(({ id }) => id.toLowerCase()));
          return {
            rates: (await expenses.perDiemRates(actor)).filter(({ id }) => changed.has(id)),
          };
        }, ["INVALID_INPUT"]),
      savePerDiemSettings: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["PerDiemSettingsSavePayload"]>(
          async () => ({
            settings: await expenses.savePerDiemSettings(
              context.getActor(),
              perDiemSettingsInput(input),
            ),
          }),
          ["INVALID_INPUT"],
        ),
    },
    types: {
      MileageDistance: {
        status: ({ status }) => toEnum(status),
      },
      MileageJourney: {
        vehicle: ({ vehicle }) => toEnum(vehicle),
      },
      MileageQuoteLine: {
        band: ({ band }) => toEnum(band),
      },
      MileageRate: {
        vehicle: ({ vehicle }) => toEnum(vehicle),
      },
      PerDiemTrip: {
        meals: ({ meals }) => meals.map((meal) => toEnum(meal)),
      },
      PerDiemQuoteLine: {
        meals: ({ meals }) => meals.map((meal) => toEnum(meal)),
      },
      PerDiemQuotePart: {
        rule: ({ rule }) => toEnum(rule),
        meal: ({ meal }) => (meal ? toEnum(meal) : null),
      },
      PerDiemPlace: {
        hmrcOver5h: (place) => ({ minor: place.hmrcOver5hMinor, currency: place.currency }),
        hmrcOver10h: (place) => ({ minor: place.hmrcOver10hMinor, currency: place.currency }),
        hmrcFullDay: (place) => ({ minor: place.hmrcFullDayMinor, currency: place.currency }),
        companyOver5h: (place) => ({ minor: place.companyOver5hMinor, currency: place.currency }),
        companyOver10h: (place) => ({ minor: place.companyOver10hMinor, currency: place.currency }),
        companyFullDay: (place) => ({ minor: place.companyFullDayMinor, currency: place.currency }),
      },
      PerDiemSettings: {
        ukFiveHour: ({ ukFiveHourMinor }) => ({ minor: ukFiveHourMinor, currency: "GBP" }),
        ukTenHour: ({ ukTenHourMinor }) => ({ minor: ukTenHourMinor, currency: "GBP" }),
        ukFifteenHour: ({ ukFifteenHourMinor }) => ({ minor: ukFifteenHourMinor, currency: "GBP" }),
        ukLate: ({ ukLateMinor }) => ({ minor: ukLateMinor, currency: "GBP" }),
      },
    },
  };
}
