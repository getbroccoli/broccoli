import { and, eq } from "drizzle-orm";
import { anyOf, type Orm, ormOf, type Tx } from "@getbroccoli/sdk/db";
import type { AuthorKind, HistoryAuthor, RecordType } from "@getbroccoli/sdk/records";

import { recordHistory } from "./recordHistoryTable";

/** Who made each of these records, as its oldest CREATED line names them, by record id; records without one are left out. */
export async function findCreators(
  db: Orm | Tx,
  recordType: RecordType,
  recordIds: readonly string[],
): Promise<Map<string, HistoryAuthor>> {
  const rows = await ormOf(db)
    .selectDistinctOn([recordHistory.recordId], {
      recordId: recordHistory.recordId,
      authorKind: recordHistory.authorKind,
      authorId: recordHistory.authorId,
    })
    .from(recordHistory)
    .where(
      and(
        eq(recordHistory.recordType, recordType),
        anyOf(recordHistory.recordId, recordIds),
        eq(recordHistory.operation, "created"),
      ),
    )
    .orderBy(recordHistory.recordId, recordHistory.id);
  return new Map(
    rows.map(({ recordId, authorKind, authorId }) => [
      recordId,
      // Stored kinds are the snake-case form of their names (RULE54).
      { kind: authorKind.toUpperCase() as AuthorKind, id: authorId },
    ]),
  );
}
