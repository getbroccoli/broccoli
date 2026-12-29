import {
  asc,
  containsPattern,
  eq,
  ilike,
  inArray,
  or,
  type Orm,
  ormOf,
  type Tx,
} from "@getbroccoli/sdk/db";

import type { PerDiemMeal } from "../domain";
import { expensePerDiemRates } from "./expensePerDiemRatesTable";
import { expensePerDiem } from "./expensePerDiemTable";

/** The trip stored for one per diem expense. Times are local "YYYY-MM-DDTHH:mm". */
export interface PerDiemWrite {
  leaveAt: string;
  returnAt: string;
  placeId: string | null;
  meals: PerDiemMeal[];
}

export type StoredPerDiem = PerDiemWrite & { expenseId: string };
export type StoredPerDiemRate = typeof expensePerDiemRates.$inferSelect;

/** The company columns of one place. HMRC columns stay as seeded. */
export interface PerDiemRateChange {
  id: string;
  over5hMinor: bigint;
  over10hMinor: bigint;
  fullDayMinor: bigint;
}

export interface PerDiemRepository {
  /** Writes the trip row, replacing an earlier one of the same expense. */
  save(expenseId: string, perDiem: PerDiemWrite): Promise<void>;
  findByExpenseIds(expenseIds: readonly string[]): Promise<StoredPerDiem[]>;
  /** Places by country, then city; `search` matches either, case ignored. */
  listRates(search?: string): Promise<StoredPerDiemRate[]>;
  findRates(ids: readonly string[]): Promise<StoredPerDiemRate[]>;
  setCompany(change: PerDiemRateChange): Promise<boolean>;
}

export function perDiemRepository(db: Orm | Tx): PerDiemRepository {
  const orm = () => ormOf(db);
  return {
    async save(expenseId, perDiem) {
      await orm()
        .insert(expensePerDiem)
        .values({ ...perDiem, expenseId })
        .onConflictDoUpdate({ target: expensePerDiem.expenseId, set: perDiem });
    },
    async findByExpenseIds(expenseIds) {
      if (expenseIds.length === 0) return [];
      const rows = await orm()
        .select()
        .from(expensePerDiem)
        .where(inArray(expensePerDiem.expenseId, [...expenseIds]));
      return rows.map((row) => ({
        ...row,
        leaveAt: localMinute(row.leaveAt),
        returnAt: localMinute(row.returnAt),
        meals: row.meals as PerDiemMeal[],
      }));
    },
    listRates: (search) => {
      const pattern = search?.trim() ? containsPattern(search.trim()) : null;
      return orm()
        .select()
        .from(expensePerDiemRates)
        .where(
          pattern
            ? or(
                ilike(expensePerDiemRates.country, pattern),
                ilike(expensePerDiemRates.city, pattern),
              )
            : undefined,
        )
        .orderBy(asc(expensePerDiemRates.country), asc(expensePerDiemRates.city));
    },
    findRates: async (ids) =>
      ids.length === 0
        ? []
        : orm()
            .select()
            .from(expensePerDiemRates)
            .where(inArray(expensePerDiemRates.id, [...ids])),
    async setCompany({ id, over5hMinor, over10hMinor, fullDayMinor }) {
      const rows = await orm()
        .update(expensePerDiemRates)
        .set({
          companyOver5hMinor: over5hMinor,
          companyOver10hMinor: over10hMinor,
          companyFullDayMinor: fullDayMinor,
        })
        .where(eq(expensePerDiemRates.id, id))
        .returning({ id: expensePerDiemRates.id });
      return rows.length > 0;
    },
  };
}

/** Postgres gives "2027-01-04 06:10:00"; the trip keeps minutes. */
function localMinute(value: string): string {
  return value.replace(" ", "T").slice(0, 16);
}
