import type { RecordType } from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { recordExportRefusalOf } from "../domain";

/** The log lines one export writes: identifiers and outcomes only, never contents. */
export interface RecordExportLogger {
  info: (fields: Record<string, unknown>, message: string) => void;
  warn: (fields: Record<string, unknown>, message: string) => void;
  error: (fields: Record<string, unknown>, message: string) => void;
}

/** What an export's log lines name it by. */
interface ExportNames {
  recordType?: RecordType;
  /** The registered format's name; absent for a list exported with its own columns. */
  format?: string;
  /** The past export downloaded again. */
  exportId?: string;
}

/** Runs one export and logs how it ended: exported with its counts, refused with its code, or failed. */
export async function loggedRecordExport<
  Exported extends { rowCount: number; recordCount?: number },
>(
  logger: RecordExportLogger,
  ctx: SecurityContext,
  names: ExportNames,
  run: () => Promise<Exported>,
): Promise<Exported> {
  const ids = { userId: ctx.user?.userId ?? null, ...names };
  try {
    const exported = await run();
    const { rowCount, recordCount } = exported;
    logger.info({ ...ids, rowCount, recordCount, outcome: "exported" }, "Record export");
    return exported;
  } catch (error) {
    const code = recordExportRefusalOf(error);
    if (code) {
      logger.warn({ ...ids, outcome: "refused", code }, "Record export refused");
    } else {
      logger.error({ ...ids, outcome: "failed" }, "Record export failed");
    }
    throw error;
  }
}
