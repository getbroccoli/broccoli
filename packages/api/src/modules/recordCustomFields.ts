import type { Records } from "@getbroccoli/sdk/records";

import type { CustomFields } from "../core/customFields";

/** Custom fields as modules read and save them; they are built after the handle, so looked up on each call. */
export function recordCustomFields(
  customFields: () => CustomFields,
): Pick<Records, "setFields" | "readCustomFields"> {
  return {
    setFields: (...args) => customFields().setFields(...args),
    async readCustomFields(ctx, recordType, recordIds) {
      const read = await customFields().readValues(ctx, recordType, recordIds);
      return new Map(
        [...read].map(([id, readings]) => [
          id,
          Object.fromEntries(readings.map(({ field, value }) => [field.id, value])),
        ]),
      );
    },
  };
}
