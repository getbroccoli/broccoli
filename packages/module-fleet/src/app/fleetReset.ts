import type { Tx } from "@broccoli/sdk/db";
import type { Records } from "@broccoli/sdk/records";
import type { SecurityContext } from "@broccoli/sdk/security";

import { jobRepository, truckRepository } from "../db";

/** The fleet's part of a workspace reset: its jobs and trucks, and their history, go with the people. */
export function fleetReset(records: Records) {
  return {
    // Only the reset writes fleet rows, and a scheduled read holds employee writes, which the reset takes first.
    lock: (ctx: SecurityContext) => {
      ctx.requireSetupAccess("MANAGE_WORKSPACE");
      return Promise.resolve();
    },
    reset: async (ctx: SecurityContext, tx: Tx) => {
      ctx.requireSetupAccess("MANAGE_WORKSPACE");
      await jobRepository(tx).deleteAll();
      await truckRepository(tx).deleteAll();
      await records.trusted(tx).purgeHistory("acme.fleet.Job");
      await records.trusted(tx).purgeHistory("acme.fleet.Truck");
    },
  };
}
