import type { Orm } from "@getbroccoli/sdk/db";

import { exampleItems, exampleAssets } from "../../src/db";

export async function seedAsset(
  orm: Orm,
  input: Pick<typeof exampleAssets.$inferInsert, "name" | "fields">,
): Promise<string> {
  const [asset] = await orm.insert(exampleAssets).values(input).returning({ id: exampleAssets.id });
  return asset!.id;
}

export async function seedItem(
  orm: Orm,
  input: Pick<
    typeof exampleItems.$inferInsert,
    "reference" | "date" | "assigneeId" | "coordinatorId" | "assetId" | "locationId" | "notes"
  > &
    Partial<
      Pick<
        typeof exampleItems.$inferInsert,
        "status" | "points" | "memberIds" | "costMinor" | "costCurrency" | "shared"
      >
    >,
): Promise<string> {
  const [item] = await orm
    .insert(exampleItems)
    .values({ ...input, status: input.status ?? "planned" })
    .returning({ id: exampleItems.id });
  return item!.id;
}
