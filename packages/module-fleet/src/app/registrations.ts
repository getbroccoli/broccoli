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
