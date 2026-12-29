import { and, eq } from "drizzle-orm";
import { anyOf, type Orm, ormOf, type Tx } from "@getbroccoli/sdk/db";
import type { LabelColour, RecordType } from "@getbroccoli/sdk/records";

import { recordColours } from "./recordColoursTable";

/** The colours people gave their records. */
export interface RecordColourRepository {
  /** The colours of these records, by record id; a record without one is left out. */
  find: (recordType: RecordType, recordIds: readonly string[]) => Promise<Map<string, LabelColour>>;
  save: (recordType: RecordType, recordId: string, colour: LabelColour) => Promise<void>;
  delete: (recordType: RecordType, recordId: string) => Promise<void>;
}

export function recordColourRepository(db: Orm | Tx): RecordColourRepository {
  const orm = ormOf(db);
  return {
    find: async (recordType, recordIds) => {
      const rows = await orm
        .select({ recordId: recordColours.recordId, colour: recordColours.colour })
        .from(recordColours)
        .where(
          and(eq(recordColours.recordType, recordType), anyOf(recordColours.recordId, recordIds)),
        );
      return new Map(rows.map(({ recordId, colour }) => [recordId, colour]));
    },
    save: async (recordType, recordId, colour) => {
      await orm
        .insert(recordColours)
        .values({ recordType, recordId, colour })
        .onConflictDoUpdate({
          target: [recordColours.recordType, recordColours.recordId],
          set: { colour },
        });
    },
    delete: async (recordType, recordId) => {
      await orm
        .delete(recordColours)
        .where(and(eq(recordColours.recordType, recordType), eq(recordColours.recordId, recordId)));
    },
  };
}
