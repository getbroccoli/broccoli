import { and, asc, eq, inArray, type Orm, ormOf, sql, type Tx } from "@getbroccoli/sdk/db";

import type { MileageVehicle } from "../domain";
import { expenseMileage } from "./expenseMileageTable";
import { expenseMileageRates } from "./expenseMileageRatesTable";
import { expenses } from "./expensesTable";

/** The journey stored for one mileage expense. */
export interface MileageWrite {
  origin: string;
  destination: string;
  returnJourney: boolean;
  /** One decimal, such as "151.0". */
  miles: string;
  vehicle: MileageVehicle;
  passengers: number;
  purpose: string | null;
}

export type StoredMileage = typeof expenseMileage.$inferSelect;
export type StoredMileageRate = typeof expenseMileageRates.$inferSelect;

export interface MileageRepository {
  insert(expenseId: string, mileage: MileageWrite): Promise<void>;
  /** Replaces the journey row. The expense already exists. */
  replace(expenseId: string, mileage: MileageWrite): Promise<void>;
  findByExpenseIds(expenseIds: readonly string[]): Promise<StoredMileage[]>;
  /**
   * Car and van miles already claimed, one row per journey. `approved` is not a status yet, so
   * it adds nothing. The caller sums the tax year it needs.
   */
  claimedCarMiles(
    employeeIds: readonly string[],
    excludeId: string | null,
  ): Promise<{ employeeId: string; spendDate: string; miles: string }[]>;
  /** Every rate row, earliest first within a vehicle. */
  list(): Promise<StoredMileageRate[]>;
  /** The company pence of one row. HMRC pence stay as seeded. */
  setCompany(id: string, companyFirst: number, companyAbove: number): Promise<void>;
}

export function mileageRepository(db: Orm | Tx): MileageRepository {
  const orm = () => ormOf(db);
  return {
    async insert(expenseId, mileage) {
      await orm()
        .insert(expenseMileage)
        .values({ ...mileage, expenseId });
    },
    async replace(expenseId, mileage) {
      await orm()
        .update(expenseMileage)
        .set(mileage)
        .where(eq(expenseMileage.expenseId, expenseId));
    },
    findByExpenseIds: async (expenseIds) =>
      expenseIds.length === 0
        ? []
        : orm()
            .select()
            .from(expenseMileage)
            .where(inArray(expenseMileage.expenseId, [...expenseIds])),
    async claimedCarMiles(employeeIds, excludeId) {
      if (employeeIds.length === 0) return [];
      const rows = await orm()
        .select({
          employeeId: expenses.employeeId,
          spendDate: expenses.spendDate,
          miles: expenseMileage.miles,
        })
        .from(expenseMileage)
        .innerJoin(expenses, eq(expenses.id, expenseMileage.expenseId))
        .where(
          and(
            inArray(expenses.employeeId, [...employeeIds]),
            eq(expenseMileage.vehicle, "car_or_van"),
            sql`${expenses.status} in ('submitted', 'approved')`,
            excludeId ? sql`${expenses.id} <> ${excludeId}` : undefined,
          ),
        );
      return rows.flatMap((row) =>
        row.spendDate === null ? [] : [{ ...row, spendDate: row.spendDate }],
      );
    },
    list: () =>
      orm()
        .select()
        .from(expenseMileageRates)
        .orderBy(asc(expenseMileageRates.vehicle), asc(expenseMileageRates.effectiveFrom)),
    async setCompany(id, companyFirst, companyAbove) {
      await orm()
        .update(expenseMileageRates)
        .set({ companyFirst, companyAbove })
        .where(eq(expenseMileageRates.id, id));
    },
  };
}

/** A numeric miles value as tenths. "9880.0" is 98800. */
export function tenthsOf(value: string): number {
  const [whole = "0", fraction = ""] = value.split(".");
  const sign = whole.startsWith("-") ? -1 : 1;
  return sign * (Number(whole.replace("-", "")) * 10 + Number(fraction[0] ?? "0"));
}
