/** The operation that changes terms and their working weeks, and opens Terms in Settings. */
const TERMS_OPERATION = "employees.MANAGE_TERMS";
/** The operation that changes time off settings, a person's own rules among them. */
const TIME_OFF_SETTINGS_OPERATION = "timeOff.MANAGE_SETTINGS";

interface TermsTabAccess {
  linksToSettings: boolean;
  change: boolean;
  weekEdit: boolean;
  partEdits: boolean;
}

/**
 * What a person's terms tab offers the viewer: Terms' Settings link, the terms and their working
 * week, and the person's own time off rules, each under the operation the server checks.
 */
export function termsTabAccess(operations: readonly string[]): TermsTabAccess {
  const changesTerms = operations.includes(TERMS_OPERATION);
  return {
    linksToSettings: changesTerms,
    change: changesTerms,
    weekEdit: changesTerms,
    partEdits: operations.includes(TIME_OFF_SETTINGS_OPERATION),
  };
}
