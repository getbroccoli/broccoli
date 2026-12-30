/** cmdk value for a picker's "No <field>" row; record values carry a prefix so no id can match it. */
export const NO_RECORD_OPTION = "no-record";

/** cmdk value for the row that adds a record named as typed. */
export const ADD_RECORD_OPTION = "add-record";

/** The cmdk value of a record picker's record row. */
export function recordOptionValueOf(recordId: string): string {
  return `record:${JSON.stringify(recordId)}`;
}
