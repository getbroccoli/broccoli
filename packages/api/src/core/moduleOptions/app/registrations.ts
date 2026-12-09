// What this feature adds to core's shared registries.

declare module "@getbroccoli/sdk/records" {
  interface RecordTypes {
    /** A module's options; the record id is the module id. */
    module_options: true;
  }
}

export {};
