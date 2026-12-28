import { z } from "zod";
import type { PageActionRegistration } from "@getbroccoli/sdk/module";
import type { Records } from "@getbroccoli/sdk/records";

/** The asset page's own action: sets an asset's custom fields as the person who pressed the button. */
export function assetActions(records: Records) {
  return {
    // Core checks the asset's update grant and each field, as built-in fields are checked.
    "acme.example.setAssetFields": {
      params: z.strictObject({
        assetId: z.uuid(),
        values: z.record(z.string(), z.unknown()),
      }),
      run: async (ctx, tx, { assetId, values }) => {
        await records.setFields(ctx, tx, "acme.example.Asset", assetId, values);
      },
    } satisfies PageActionRegistration<{ assetId: string; values: Record<string, unknown> }>,
  };
}
