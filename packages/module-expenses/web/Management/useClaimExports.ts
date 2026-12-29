import { useRecordExports } from "@getbroccoli/web-sdk/records";

import { t } from "../i18n";
import type { ManagementSearch } from "../managementSearch";

import { CLAIM_RECORD_TYPE, claimExportOf } from "./claimExport";
import type { ClaimViewName } from "./claimFilters";

/** Exports in the formats registered for claims, of the claims this view and its filters show. */
export function useClaimExports(
  search: ManagementSearch,
  view: ClaimViewName,
): ReturnType<typeof useRecordExports> {
  return useRecordExports({
    recordType: CLAIM_RECORD_TYPE,
    words: { one: t("management.export.claim"), other: t("management.export.claimsWord") },
    readRecords: () => ({ filter: claimExportOf(search, view).filter }),
  });
}
