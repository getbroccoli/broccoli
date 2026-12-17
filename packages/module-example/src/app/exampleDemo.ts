import { todayInUtc } from "@getbroccoli/sdk/dates";
import type { Tx } from "@getbroccoli/sdk/db";
import type { Employee } from "@getbroccoli/sdk/employees";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { type Asset, assetRepository, itemRepository, type NewItem } from "../db";

/** The demo company's assets and items, so the example's screens open with sample records. */
export const exampleDemo = {
  fill: async (_ctx: SecurityContext, tx: Tx, people: readonly Employee[]) => {
    const assets = await insertAssets(tx);
    const date = todayInUtc();
    await itemRepository(tx).insertMany(
      DEMO_ITEMS.map((item, index) => ({
        ...item,
        assetId: assets[index % assets.length]!.id,
        date,
        assigneeId: personAt(people, index).id,
        coordinatorId: personAt(people, index + 1).id,
      })),
    );
  },
};

/** The assets' names; the list page shows all three. */
const ASSET_NAMES = ["Meeting room", "Projector", "Van"];

/** The board shows today's items, so the demo's items carry today's date. */
const DEMO_ITEMS = [
  {
    reference: "ISS-1",
    status: "planned",
    notes: null,
    points: 3,
    costMinor: 18640n,
    costCurrency: "GBP",
  },
  { reference: "ISS-2", status: "active", notes: null, points: 5 },
  {
    reference: "ISS-3",
    status: "active",
    notes:
      "## Handover\n\nThe projector needs a new lamp.\n\n- [ ] Order the lamp\n- [x] Book the room",
    points: 2,
  },
  { reference: "ISS-4", status: "done", notes: null, points: 5 },
] as const satisfies readonly (Pick<NewItem, "reference" | "status" | "notes" | "points"> &
  Partial<Pick<NewItem, "costMinor" | "costCurrency">>)[];

async function insertAssets(tx: Tx): Promise<Asset[]> {
  const assets: Asset[] = [];
  for (const name of ASSET_NAMES) assets.push(await assetRepository(tx).insert(name));
  return assets;
}

/** The people in turn, so every assignee and coordinator slot is filled with only two people. */
function personAt(people: readonly Employee[], index: number): Employee {
  return people[index % people.length]!;
}
