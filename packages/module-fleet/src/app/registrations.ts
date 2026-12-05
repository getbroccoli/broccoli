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
    /** Stores a service request sent through the public form; its record id goes to later steps. */
    "acme.fleet.createRequest": { name: string; email: string; details: string };
  }
}

declare module "@broccoli/sdk/records" {
  interface RecordTypes {
    /** A truck of the fleet; the record id is the truck's. */
    "acme.fleet.Truck": true;
    /** A job a driver drives on one day; the record id is the job's. */
    "acme.fleet.Job": true;
    /** A request for service sent through the public form; the record id is the request's. */
    "acme.fleet.ServiceRequest": true;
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
