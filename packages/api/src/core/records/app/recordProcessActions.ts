import { z } from "zod";
import { ApplicationError } from "@getbroccoli/sdk";
import type { Tx } from "@getbroccoli/sdk/db";
import type { ProcessActionRegistration } from "@getbroccoli/sdk/processes";
import type { HistoryCause, RecordType, RecordTypeRegistry } from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { registrationOf, takesWritableCustomFields } from "../domain";
import type { SetFieldsParams } from "./registrations";

/** The action step that stores custom field values on a module record, as the person whose step runs it. */
export function recordProcessActions({
  setFields,
  recordTypes,
}: {
  setFields: (
    ctx: SecurityContext,
    tx: Tx,
    recordType: RecordType,
    recordId: string,
    values: Readonly<Record<string, unknown>>,
    cause: HistoryCause,
  ) => Promise<void>;
  recordTypes: RecordTypeRegistry;
}): { "records.setFields": ProcessActionRegistration<SetFieldsParams> } {
  return {
    "records.setFields": {
      params: z.strictObject({
        // Startup refuses a type no person can write, as the run's own guard would.
        recordType: z
          .string()
          .refine((type) =>
            takesWritableCustomFields(registrationOf(recordTypes, type as RecordType)),
          ),
        recordId: z.string().min(1),
        values: z
          .record(z.string(), z.string().nullable())
          .refine((values) => Object.keys(values).length > 0),
      }),
      customFieldsOf,
      async run(_ctx, tx, { params, author, cause }) {
        // A step runs as Broccoli with the person as author: without one, no rights could refuse it.
        if (!author.user) {
          throw new ApplicationError("FORBIDDEN", "records.setFields runs only for a person");
        }
        await setFields(
          author,
          tx,
          params.recordType as RecordType,
          params.recordId,
          params.values,
          cause,
        );
      },
    },
  };
}

/** The custom field ids these unparsed params give values of. */
function customFieldsOf(params: unknown): string[] {
  const values = (params as { values?: unknown } | null)?.values;
  return isPlainObject(values) ? Object.keys(values) : [];
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
