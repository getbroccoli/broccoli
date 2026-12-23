import { useQuery } from "@apollo/client/react";

import { PageRecordDocument, RecordListTypeDocument } from "@/__generated__/graphql";

import { CREATED_BY, fieldsOf, type ListField, type ListRecordType } from "./listField";
import { type LinkedLabels, useLinkedLabels } from "./useLinkedLabels";

/** One record's fields as the viewer may read them, or why they cannot show. */
export type PageRecord =
  | {
      status: "ready";
      type: ListRecordType;
      fields: ListField[];
      values: Record<string, unknown>;
      labels: LinkedLabels;
      /** Whether the viewer may update the record, so a saving form is enabled. */
      canUpdate: boolean;
    }
  | { status: "loading" | "refused" | "missing" }
  | { status: "failed"; retry: () => void };

/**
 * Reads the named fields of one record through the record port, as the viewer: refused without a
 * read grant on its type, missing when the viewer cannot read the record, and without an id
 * missing too, or ready with each field's default when `blankWithoutId`, as a form for a new record starts.
 */
export function usePageRecord(
  recordType: string,
  recordId: string | null,
  fieldNames: readonly string[],
  { blankWithoutId = false } = {},
): PageRecord {
  const types = useQuery(RecordListTypeDocument, { fetchPolicy: "cache-first" });
  const type = types.data?.recordTypes.find((each) => each.recordType === recordType);
  const fields = fieldNames.flatMap((name) => fieldsOf(type).find((f) => f.name === name) ?? []);
  const records = useQuery(PageRecordDocument, {
    variables: {
      recordType,
      ids: recordId ? [recordId] : [],
      withCreatedBy: fields.includes(CREATED_BY),
    },
    skip: !type || !recordId,
  });
  const record = records.data?.recordsByIds[0];
  const values = record && withCreatedBy(record);
  const labels = useLinkedLabels(fields, values && [{ values }]);

  if (types.error && !types.data) return { status: "failed", retry: () => void types.refetch() };
  if (!types.data) return { status: "loading" };
  if (!type) return { status: "refused" };
  if (!recordId)
    return blankWithoutId
      ? {
          status: "ready",
          type,
          fields,
          values: defaultsOf(fields, type),
          labels,
          canUpdate: false,
        }
      : { status: "missing" };
  if (records.error && !records.data) {
    return { status: "failed", retry: () => void records.refetch() };
  }
  if (!records.data) return { status: "loading" };
  if (!values) return { status: "missing" };
  return {
    status: "ready",
    type,
    fields,
    values,
    labels,
    canUpdate: record?.access.canUpdate ?? false,
  };
}

/** A record's values, with who created it under `createdBy` when it was asked for. */
export function withCreatedBy(record: { valuesJson: unknown; createdBy?: unknown }) {
  const values = record.valuesJson as Record<string, unknown>;
  return record.createdBy === undefined ? values : { ...values, createdBy: record.createdBy };
}

/**
 * What a blank form starts with: the default of each field that has one, and of each field that
 * decides whether another shows, as the new record will hold it.
 */
function defaultsOf(fields: readonly ListField[], type: ListRecordType): Record<string, unknown> {
  const deciding = fieldsOf(type).filter(({ name }) =>
    fields.some((field) => field.shownWhen?.field === name),
  );
  return Object.fromEntries(
    [...fields, ...deciding].flatMap((field) =>
      field.default ? [[field.name, field.default]] : [],
    ),
  );
}
