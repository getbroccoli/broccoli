// What this module adds to core's shared registries.

declare module "@broccoli/sdk/records" {
  interface RecordTypes {
    /** A workspace permission profile; the record id is its stable key. */
    permission_profile: true;
  }
}

export {};
