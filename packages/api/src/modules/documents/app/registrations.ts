// What this module adds to core's shared registries.

export {};

declare module "@getbroccoli/sdk/records" {
  interface RecordTypes {
    document: true;
    /** A kind of document; the record id is the category's key. */
    document_category: true;
  }
}
