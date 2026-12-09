// What this module adds to core's shared registries.

/** The custom field values an action step sets on one record, by field id. */
export interface SetFieldsParams {
  recordType: string;
  recordId: string;
  values: Record<string, string | null>;
}

declare module "@getbroccoli/sdk/processes" {
  interface ProcessActions {
    "records.setFields": SetFieldsParams;
  }
}
