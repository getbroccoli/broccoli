import { invalidInput } from "@getbroccoli/sdk";
import { type Orm, type Tx } from "@getbroccoli/sdk/db";
import { todayInLondon } from "@getbroccoli/sdk/dates";

import {
  MILEAGE_RATE_VEHICLES,
  type MileageRateVehicle,
  mileageRepository,
  type StoredMileageRate,
} from "../db";
import { ratesInForce } from "../domain";

/** Most pence per mile a company rate may be. */
const MAX_PENCE = 999;

/** Company pence an admin sets for the rate row in force today. */
export interface MileageRateInput {
  vehicle: string;
  companyFirstPence: number;
  companyAbovePence: number;
}

/** One rate row in force, HMRC and company pence side by side. */
export interface MileageRateView {
  vehicle: MileageRateVehicle;
  effectiveFrom: string;
  hmrcFirstPence: number;
  hmrcAbovePence: number;
  companyFirstPence: number;
  companyAbovePence: number;
}

/** The rate rows in force today, one per vehicle. */
export async function readMileageRates(db: Orm | Tx): Promise<MileageRateView[]> {
  return ratesInForce(await mileageRepository(db).list(), todayInLondon()).map(rateView);
}

/** Writes company pence onto the rows in force today. HMRC pence stay as seeded. */
export async function applyCompanyRates(tx: Tx, input: readonly MileageRateInput[]): Promise<void> {
  const updates = parseRateUpdates(input);
  const today = todayInLondon();
  const current = ratesInForce(await mileageRepository(tx).list(), today);
  const rates = mileageRepository(tx);
  for (const update of updates) {
    const row = current.find((rate) => rate.vehicle === update.vehicle);
    if (!row) throw invalidInput([{ field: "vehicle", code: "invalid" }]);
    await rates.setCompany(row.id, update.companyFirstPence, update.companyAbovePence);
  }
}

function rateView(row: StoredMileageRate): MileageRateView {
  return {
    vehicle: row.vehicle,
    effectiveFrom: row.effectiveFrom,
    hmrcFirstPence: row.hmrcFirst,
    hmrcAbovePence: row.hmrcAbove,
    companyFirstPence: row.companyFirst,
    companyAbovePence: row.companyAbove,
  };
}

function parseRateUpdates(input: readonly MileageRateInput[]) {
  const refused = input.flatMap((rate, index) => [
    ...((MILEAGE_RATE_VEHICLES as readonly string[]).includes(rate.vehicle)
      ? []
      : [{ field: `rates.${index}.vehicle`, code: "invalid" }]),
    ...penceRefusals(rate.companyFirstPence, `rates.${index}.companyFirstPence`),
    ...penceRefusals(rate.companyAbovePence, `rates.${index}.companyAbovePence`),
  ]);
  if (refused.length > 0) throw invalidInput(refused);
  return input as {
    vehicle: MileageRateVehicle;
    companyFirstPence: number;
    companyAbovePence: number;
  }[];
}

function penceRefusals(value: number, field: string) {
  return Number.isInteger(value) && value >= 0 && value <= MAX_PENCE
    ? []
    : [{ field, code: "invalid" }];
}
