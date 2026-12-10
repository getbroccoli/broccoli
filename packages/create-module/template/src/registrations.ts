// Adds the module's ids to the SDK's types; no runtime code. TypeScript merges only into
// modules the program imports, so each one is imported here.
import type {} from "@getbroccoli/sdk/events";
import type {} from "@getbroccoli/sdk/records";
import type {} from "@getbroccoli/sdk/security";

declare module "@getbroccoli/sdk/events" {
  interface DomainEvents {
    /** A space got a new holder; published once the change commits. */
    "acme.parking.space_assigned": { spaceId: string };
  }
}

declare module "@getbroccoli/sdk/records" {
  interface RecordTypes {
    /** A parking space; the record id is the space's. */
    "acme.parking.Space": true;
    /** A space's booking on one day; the record id is the booking's. */
    "acme.parking.Booking": true;
    /** The module's one settings row. */
    "acme.parking.Rules": true;
  }
}

declare module "@getbroccoli/sdk/security" {
  interface PermissionObjects {
    /** A parking space; about nobody. */
    "acme.parking.space": true;
    /** The module's settings; about nobody. */
    "acme.parking.rules": true;
  }
}
