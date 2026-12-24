/** cmdk value for a picker's "No <field>" row; record values carry a prefix so no id can match it. */
export const NO_RECORD_OPTION = "no-record";

/** The cmdk value of a record picker's record row. */
export function recordOptionValueOf(recordId: string): string {
  return `record:${JSON.stringify(recordId)}`;
}
