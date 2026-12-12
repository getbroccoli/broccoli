// What this feature adds to core's shared registries.

declare module "@getbroccoli/sdk/records" {
  interface RecordTypes {
    /** A custom field's definition as Settings changes it; the record id is the field's. */
    custom_field: true;
  }
}

export {};
