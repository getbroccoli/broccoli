import { RECORD_HISTORY_QUERY } from "@getbroccoli/web-sdk/records";
import { TERMS_SETTINGS_QUERIES } from "@getbroccoli/web-sdk/terms";

import { TermsTimeOffDocument, type TermsTimeOffQuery } from "../__generated__/graphql";

/** One time off type on a set of terms, with its rules. */
export type TimeOffRow = NonNullable<TermsTimeOffQuery["terms"]>["timeOff"][number];

/**
 * What a change to a set of terms' drafts or planned rules refreshes: their rules, the terms' draft
 * mark and history; the list shows published rules, which only Publish changes. The server works
 * them all out, so a refetch stays (RULE62).
 */
export const TERMS_TIME_OFF_REFETCH = [
  TermsTimeOffDocument,
  ...TERMS_SETTINGS_QUERIES,
  RECORD_HISTORY_QUERY,
];
