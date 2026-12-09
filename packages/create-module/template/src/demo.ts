import { ormOf, type Tx } from "@getbroccoli/sdk/db";
import type { Employee } from "@getbroccoli/sdk/employees";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { parkingSpaces } from "./parkingSpaces";

/** The demo company's spaces: the first two held by its first two people, the third free. */
export const parkingDemo = {
  fill: async (_ctx: SecurityContext, tx: Tx, people: readonly Employee[]) => {
    await ormOf(tx)
      .insert(parkingSpaces)
      .values([
        { label: "A1", holderId: people[0]?.id },
        { label: "A2", holderId: people[1]?.id },
        { label: "B1" },
      ]);
  },
};
