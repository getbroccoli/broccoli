// Adds the module's ids to the SDK's types; no runtime code. TypeScript merges only into
// modules the program imports, so each one is imported here.
import type {} from "@getbroccoli/sdk/events";
import type {} from "@getbroccoli/sdk/records";
import type {} from "@getbroccoli/sdk/security";

declare module "@getbroccoli/sdk/events" {
  interface DomainEvents {
    /** A space got a new holder; `byEmployeeId` made the change, published once it commits. */
    "acme.parking.space_assigned": { spaceId: string; byEmployeeId: string | null };
  }
}

declare module "@getbroccoli/sdk/records" {
  interface RecordTypes {
    /** A parking space; the record id is the space's. */
    "acme.parking.Space": true;
  }
}

declare module "@getbroccoli/sdk/security" {
  interface PermissionObjects {
    /** A parking space; about nobody. */
    "acme.parking.space": true;
  }
}
