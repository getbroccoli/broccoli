import { z } from "zod";
import { ApplicationError } from "@broccoli/sdk";
import type { Tx } from "@broccoli/sdk/db";
import type { ProcessActionRegistration } from "@broccoli/sdk/processes";
import type { HistoryCause, RecordType, RecordTypeRegistry } from "@broccoli/sdk/records";
import type { SecurityContext } from "@broccoli/sdk/security";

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
        // The types the run's own guard writes: custom fields, permissions and a port, or none can.
        recordType: z.string().refine((type) => writableRecordType(recordTypes, type)),
        recordId: z.string().min(1),
        values: z
          .record(z.string(), z.string().nullable())
          .refine((values) => Object.keys(values).length > 0),
      }),
      customFieldsOf,
      async run(_system, tx, { params, author, cause }) {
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

/** Whether `setFields` can write a record of this type, as its run-time guard refuses the rest. */
function writableRecordType(recordTypes: RecordTypeRegistry, type: string): boolean {
  const registration = recordTypes[type as RecordType];
  return !!registration?.customFields && "permissions" in registration && !!registration.port;
}

/** The custom field ids these unparsed params give values of. */
function customFieldsOf(params: unknown): string[] {
  const values = (params as { values?: unknown } | null)?.values;
  return isPlainObject(values) ? Object.keys(values) : [];
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
