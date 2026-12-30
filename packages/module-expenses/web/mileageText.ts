import type { MileageBand, MileageDistanceStatus, MileageVehicle } from "./__generated__/graphql";
import { t } from "./i18n";

/** Full width of the higher-rate bar. Only the server's bands decide what a mile pays. */
const HIGHER_RATE_MILES = 10_000;

/** At most 99999.9 miles, one decimal, matching the journey the server accepts. */
const MAX_MILES_TENTHS = 999_999;

const MILES_PATTERN = /^(\d{1,5})(?:\.(\d))?$/;

/** Miles as typed, in tenths. Null when it is not a positive number of at most one decimal. */
export function milesTenths(text: string): number | null {
  const match = MILES_PATTERN.exec(text.trim());
  if (!match) return null;
  const tenths = Number(match[1]) * 10 + Number(match[2] ?? "0");
  return tenths > 0 && tenths <= MAX_MILES_TENTHS ? tenths : null;
}

/** "9880.0" as "9,880", and "38.5" kept. A trailing ".0" is the stored decimal, not a tenth. */
export function milesLabel(miles: string): string {
  const shown = miles.endsWith(".0") ? miles.slice(0, -2) : miles;
  const [whole = "0", fraction] = shown.split(".");
  const grouped = Number(whole).toLocaleString("en-GB");
  return fraction === undefined ? grouped : `${grouped}.${fraction}`;
}

/**
 * Half the miles when they split into exact tenths, for a return journey's helper.
 * Null when the miles are not a whole number of tenths, or the half would be a twentieth.
 */
export function eachWayMiles(miles: string): string | null {
  const tenths = milesTenths(miles);
  if (tenths === null || tenths % 2 !== 0) return null;
  const half = tenths / 2;
  return milesLabel(`${Math.trunc(half / 10)}.${half % 10}`);
}

/** Google's one-way driving distance between two addresses, or why there is none. */
export type DrivingDistance = { status: MileageDistanceStatus; miles: string | null };

/** The parts of a journey its route depends on. */
export type Journey = { origin: string; destination: string; vehicle: MileageVehicle };

/** What the form says about Google's distance, for the whole journey as the miles field counts it. */
export function drivingDistanceText(
  { status, miles }: DrivingDistance,
  returnJourney: boolean,
): string {
  if (miles === null) return t(`mileage.distance.${status}`);
  const shown = milesLabel(journeyMiles(miles, returnJourney));
  const distance = returnJourney
    ? t("mileage.distance.thereAndBack", { miles: shown })
    : t("mileage.line.plain", { miles: shown });
  return t(`mileage.distance.${status}`, { distance });
}

/**
 * Google's miles beside the claimed ones, when they are a mile or more apart. Null when they are
 * closer, or Google gave no sure distance.
 */
export function claimedMilesText(
  { status, miles }: DrivingDistance,
  claimed: { miles: string; returnJourney: boolean },
): string | null {
  if (status !== "DISTANCE_FOUND" || miles === null) return null;
  const found = journeyMiles(miles, claimed.returnJourney);
  // In whole tenths, as 32.8 - 31.8 is just under 1.
  if (Math.abs(tenths(found) - tenths(claimed.miles)) < 10) return null;
  return t("mileage.distance.claimed", {
    miles: milesLabel(found),
    claimed: milesLabel(claimed.miles),
  });
}

/** The journey's route on Google Maps, which opens without a key. */
export function mapsUrl({ origin, destination, vehicle }: Journey): string {
  const url = new URL("https://www.google.com/maps/dir/?api=1");
  url.searchParams.set("origin", origin.trim());
  url.searchParams.set("destination", destination.trim());
  url.searchParams.set("travelmode", vehicle === "BICYCLE" ? "bicycling" : "driving");
  return url.href;
}

/** One-way miles with one decimal, doubled for a return journey. */
function journeyMiles(oneWay: string, returnJourney: boolean): string {
  return returnJourney ? (Number(oneWay) * 2).toFixed(1) : oneWay;
}

function tenths(miles: string): number {
  return Math.round(Number(miles) * 10);
}

/** How full the higher-rate bar is, from the miles this journey would reach. */
export function higherRateFill(milesAfter: string): number {
  const miles = Number(milesAfter);
  if (!Number.isFinite(miles) || miles <= 0) return 0;
  return Math.min(100, (miles / HIGHER_RATE_MILES) * 100);
}

/**
 * The amount row's words. A motorcycle or bicycle has one rate, so its line stays plain.
 * A stored line whose band no longer matches the quote stays plain too.
 */
export function mileageLineLabel(
  band: MileageBand | null,
  miles: string,
  vehicle: MileageVehicle,
): string {
  const shown = milesLabel(miles);
  if (band === "FIRST" && vehicle === "CAR_OR_VAN") {
    return t("mileage.line.first", { miles: shown });
  }
  if (band === "ABOVE") return t("mileage.line.above", { miles: shown });
  if (band === "PASSENGER") return t("mileage.line.passenger", { miles: shown });
  return t("mileage.line.plain", { miles: shown });
}

/**
 * Bands for stored lines when the quote still splits the same miles.
 * A later claim moves the counter, so a mismatch keeps the stored amounts unlabeled.
 */
export function bandsMatchingQuote(
  storedMiles: readonly (string | null)[],
  quote: readonly { band: MileageBand; miles: string }[] | undefined,
): (MileageBand | null)[] {
  if (!quote || quote.length !== storedMiles.length) return storedMiles.map(() => null);
  const same = quote.every((line, index) => line.miles === storedMiles[index]);
  return same ? quote.map((line) => line.band) : storedMiles.map(() => null);
}

/** HMRC pence as the rates table shows them: one figure when the bands match. */
export function hmrcRateText(first: number, above: number): string {
  if (first === above) return t("settings.expenses.rates.hmrcOne", { first: String(first) });
  return t("settings.expenses.rates.hmrcThen", { first: String(first), above: String(above) });
}

type CarRate = {
  vehicle: string;
  hmrcFirstPence: number;
  hmrcAbovePence: number;
  companyFirstPence: number;
  companyAbovePence: number;
};

/** The taxable-excess warning, only when a car band pays more than HMRC. The first band wins. */
export function carRateWarning(rate: CarRate): string | null {
  if (rate.vehicle !== "CAR_OR_VAN") return null;
  const firstGap = rate.companyFirstPence - rate.hmrcFirstPence;
  if (firstGap > 0) {
    return t("settings.expenses.rates.warnFirst", {
      gap: String(firstGap),
      hmrc: String(rate.hmrcFirstPence),
    });
  }
  const aboveGap = rate.companyAbovePence - rate.hmrcAbovePence;
  if (aboveGap > 0) {
    return t("settings.expenses.rates.warnAbove", {
      gap: String(aboveGap),
      hmrc: String(rate.hmrcAbovePence),
    });
  }
  return null;
}
