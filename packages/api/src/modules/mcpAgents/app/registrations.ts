// What MCP agents add to core's shared registries.

declare module "@getbroccoli/sdk/records" {
  interface CauseKinds {
    /** An agent asked the owner to review its sandbox's build; the ref is the reviewed run. */
    SANDBOX_REVIEW_REQUESTED: true;
    /** A version was published from a sandbox; the ref is the publish attempt. */
    SANDBOX_VERSION_PUBLISHED: true;
  }
}

export {};
