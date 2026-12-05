declare module "@broccoli/sdk/events" {
  interface DomainEvents {
    /** A job's fields changed, by name; published once the change commits. */
    "acme.fleet.job_updated": { jobId: string; fields: string[] };
    /** A job was added; published once it commits. */
    "acme.fleet.job_created": { jobId: string };
  }
}

declare module "@broccoli/sdk/processes" {
  interface ProcessActions {
    /** Gives a job another driver, or none. */
    "acme.fleet.reassignJob": { jobId: string; driverId: string | null };
    /** Adds a planned job; its record id goes to later steps. */
    "acme.fleet.createJob": { reference: string; date?: string; driverId?: string | null };
    /** Sets a job's status, for an author who can read the job. */
    "acme.fleet.setJobStatus": { jobId: string; status: "planned" | "driving" | "done" };
  }
}

declare module "@broccoli/sdk/records" {
  interface RecordTypes {
    /** A truck of the fleet; the record id is the truck's. */
    "acme.fleet.Truck": true;
    /** A job a driver drives on one day; the record id is the job's. */
    "acme.fleet.Job": true;
  }
}

declare module "@broccoli/sdk/security" {
  interface PermissionObjects {
    /** A truck; about nobody. */
    "acme.fleet.truck": true;
    /** A job; its subject is its driver, nobody without one. */
    "acme.fleet.job": true;
  }
}

export {};
