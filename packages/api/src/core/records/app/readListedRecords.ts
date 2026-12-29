import type {
  PortRecord,
  RecordPort,
  RecordType,
  RecordTypeRegistry,
} from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import {
  EXPORT_MAX_ROWS,
  ExportTooManyRowsError,
  parseRecordListArgs,
  type RecordListInput,
  registrationOf,
} from "../domain";

/** Every record of a list the caller may read, for an export; refuses more than 10,000. */
export async function readListedRecords(
  ctx: SecurityContext,
  registry: RecordTypeRegistry,
  port: RecordPort,
  input: Pick<RecordListInput, "filter" | "search" | "order">,
): Promise<PortRecord[]> {
  const checked = parseRecordListArgs(port.fields, input, {
    employeeId: ctx.user?.employeeId ?? null,
    canonicalId: (type, id) =>
      registrationOf(registry, type as RecordType)?.canonicalId(id) ?? null,
  });
  const page = await port.list(ctx, { ...checked, first: EXPORT_MAX_ROWS, after: null });
  if (page.pageInfo.hasNextPage) throw new ExportTooManyRowsError();
  return page.edges.map(({ node }) => node);
}
