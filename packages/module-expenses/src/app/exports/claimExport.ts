import type { RecordExportRegistration } from "@getbroccoli/sdk/records";

import { CLAIM, CLAIM_RECORD_TYPE } from "../claimRecordType";

/** What every format of claims shares: only people who read everyone's claims may use it. */
export const CLAIM_EXPORT = {
  recordType: CLAIM_RECORD_TYPE,
  allowed: async (ctx) => (await ctx.recordScope(CLAIM, "read")) === "all",
} as const satisfies Partial<RecordExportRegistration>;
