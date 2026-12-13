import type { RecordType } from "@getbroccoli/sdk/records";

declare module "@getbroccoli/sdk/events" {
  interface DomainEvents {
    "labels.recordChanged": {
      recordType: RecordType;
      recordId: string;
      added: number;
      removed: number;
    };
  }
}
