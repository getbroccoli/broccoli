import { z } from "zod";
import { invalidInput } from "@getbroccoli/sdk";
import type { Tx } from "@getbroccoli/sdk/db";
import type { SetupPart } from "@getbroccoli/sdk/module";

import { instanceRepository } from "../db";

/** Stores the answer to receipt reading sent with the owner's account, in its transaction. */
export function receiptReadingSetupPart(isAvailable: (tx: Tx) => Promise<boolean>): SetupPart {
  return {
    key: "receiptReading",
    prepare(choice) {
      const allowed = z.boolean().safeParse(choice);
      if (!allowed.success) throw invalidInput([{ field: "receiptReading", code: "invalid" }]);
      return async (ctx, tx) => {
        ctx.requireSetupAccess("MANAGE_WORKSPACE");
        // An AI source chosen elsewhere meanwhile leaves it off instead of refusing the account.
        const allowedAt = allowed.data && (await isAvailable(tx)) ? new Date() : null;
        await instanceRepository(tx).storeReceiptReadingAllowedAt(allowedAt);
      };
    },
  };
}
