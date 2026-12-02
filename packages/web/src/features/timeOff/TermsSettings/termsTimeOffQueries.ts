import {
  EmploymentTermsDocument,
  EmploymentTermsStackDocument,
  RecordHistoryDocument,
  TermsTimeOffDocument,
  TermsTimeOffListDocument,
  type TermsTimeOffQuery,
} from "@/__generated__/graphql";

/** One time off type on a set of terms, with its rules. */
export type TimeOffRow = NonNullable<TermsTimeOffQuery["terms"]>["timeOff"][number];

/**
 * What a change to a set of terms' rules refreshes: their rules, the list, the terms' draft mark and
 * history. The server works them all out, so a refetch stays (RULE62).
 */
export const TERMS_TIME_OFF_REFETCH = [
  TermsTimeOffDocument,
  TermsTimeOffListDocument,
  EmploymentTermsStackDocument,
  EmploymentTermsDocument,
  RecordHistoryDocument,
];
