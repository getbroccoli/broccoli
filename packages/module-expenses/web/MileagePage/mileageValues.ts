import { companyToday } from "@getbroccoli/web-sdk/terms";

import type { MileageInput, MileageQuoteInput, MileageVehicle } from "../__generated__/graphql";
import { milesTenths } from "../mileageText";

/** The vehicles a journey records. A passenger is a rate, not a vehicle. */
export const JOURNEY_VEHICLES = ["CAR_OR_VAN", "MOTORCYCLE", "BICYCLE"] as const;

/** From, to and purpose, matching the server's limit. */
const TEXT_LIMIT = 200;

/** Most passengers one car or van carries. */
const MAX_PASSENGERS = 8;

/** A mileage journey as the form holds it. Miles and passengers stay text as typed. */
export type MileageValues = {
  origin: string;
  destination: string;
  returnJourney: boolean;
  miles: string;
  vehicle: MileageVehicle;
  passengers: string;
  spendDate: string;
  purpose: string;
};

type SavedJourney = {
  spendDate: string;
  mileage: {
    origin: string;
    destination: string;
    returnJourney: boolean;
    miles: string;
    vehicle: MileageVehicle;
    passengers: number;
    purpose?: string | null;
  };
};

/** A new journey: return off, so the form shows no each-way helper. */
export function newMileageValues(today = companyToday()): MileageValues {
  return {
    origin: "",
    destination: "",
    returnJourney: false,
    miles: "",
    vehicle: "CAR_OR_VAN",
    passengers: "0",
    spendDate: today,
    purpose: "",
  };
}

/** A saved journey as the form edits it. "151.0" shows as "151" beside the miles unit. */
export function mileageValuesOf(expense: SavedJourney): MileageValues {
  const { mileage } = expense;
  return {
    origin: mileage.origin,
    destination: mileage.destination,
    returnJourney: mileage.returnJourney,
    miles: mileage.miles.endsWith(".0") ? mileage.miles.slice(0, -2) : mileage.miles,
    vehicle: mileage.vehicle,
    passengers: String(mileage.passengers),
    spendDate: expense.spendDate,
    purpose: mileage.purpose ?? "",
  };
}

/** The input that saves the form. The server refuses what is still not a journey. */
export function mileageInput(values: MileageValues): MileageInput {
  return {
    spendDate: values.spendDate,
    origin: values.origin.trim(),
    destination: values.destination.trim(),
    returnJourney: values.returnJourney,
    miles: values.miles.trim(),
    vehicle: values.vehicle,
    passengers: passengerCount(values),
    purpose: values.purpose.trim() || null,
  };
}

/**
 * What a quote needs, or null while the form is not a journey yet.
 * The query stays skipped then, instead of asking the server to refuse it.
 */
export function quoteVariables(
  values: MileageValues,
  expenseId: string | null,
  today: string,
): MileageQuoteInput | null {
  const origin = values.origin.trim();
  const destination = values.destination.trim();
  const purpose = values.purpose.trim();
  const passengers = Number(values.passengers);
  const ready =
    origin !== "" &&
    destination !== "" &&
    origin.length <= TEXT_LIMIT &&
    destination.length <= TEXT_LIMIT &&
    purpose.length <= TEXT_LIMIT &&
    milesTenths(values.miles) !== null &&
    /^\d{4}-\d{2}-\d{2}$/.test(values.spendDate) &&
    values.spendDate <= today &&
    isPassengerCount(values.passengers) &&
    (values.vehicle === "CAR_OR_VAN" || passengers === 0);
  if (!ready) return null;
  return {
    ...(expenseId ? { expenseId } : {}),
    spendDate: values.spendDate,
    origin,
    destination,
    returnJourney: values.returnJourney,
    miles: values.miles.trim(),
    vehicle: values.vehicle,
    passengers,
    purpose: purpose || null,
  };
}

/** Whether text is a number of passengers a car or van can carry. */
export function isPassengerCount(text: string): boolean {
  const passengers = Number(text);
  return Number.isInteger(passengers) && passengers >= 0 && passengers <= MAX_PASSENGERS;
}

function passengerCount(values: MileageValues): number {
  if (values.vehicle !== "CAR_OR_VAN") return 0;
  const passengers = Number(values.passengers);
  // Not an integer: the server refuses it, rather than storing a guessed 0.
  return Number.isInteger(passengers) ? passengers : -1;
}
