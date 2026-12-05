import type { Tx } from "@broccoli/sdk/db";
import type { Records } from "@broccoli/sdk/records";
import type { SecurityContext } from "@broccoli/sdk/security";

import { jobRepository, serviceRequestRepository, truckRepository } from "../db";

/**
 * The fleet's part of a workspace reset: its jobs, trucks and service requests, and their history, go with the
 * people. No early lock: only the reset writes fleet rows, and a scheduled read holds employee
 * writes, which the reset takes first.
 */
export function fleetReset(records: Records) {
  return {
    reset: async (ctx: SecurityContext, tx: Tx) => {
      ctx.requireSetupAccess("MANAGE_WORKSPACE");
      await jobRepository(tx).deleteAll();
      await truckRepository(tx).deleteAll();
      await serviceRequestRepository(tx).deleteAll();
      await records.trusted(tx).purgeHistory("acme.fleet.Job");
      await records.trusted(tx).purgeHistory("acme.fleet.Truck");
      await records.trusted(tx).purgeHistory("acme.fleet.ServiceRequest");
    },
  };
}
