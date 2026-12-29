import { useQuery } from "@apollo/client/react";

import { PageRecordDocument, RecordListTypeDocument } from "@/__generated__/graphql";

import {
  CREATED_BY,
  fieldsOf,
  type ListField,
  type ListRecordType,
  namedFieldsOf,
} from "./listField";
import { type LinkedLabels, useLinkedLabels } from "./useLinkedLabels";

/** One record's fields as the viewer may read them, or why they cannot show. */
export type PageRecord =
  | {
      status: "ready";
      type: ListRecordType;
      /** Every field name asked for but those the record hides from the viewer. */
      names: string[];
      fields: ListField[];
      values: Record<string, unknown>;
      labels: LinkedLabels;
      /** Whether the viewer may update the record, so a saving form is enabled. */
      canUpdate: boolean;
      /** The fields a saving form may change one by one. */
      editableFields: readonly string[];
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
  const described = fieldsOf(type);
  const asked = namedFieldsOf(fieldNames, described);
  const records = useQuery(PageRecordDocument, {
    variables: {
      recordType,
      ids: recordId ? [recordId] : [],
      withCreatedBy: asked.includes(CREATED_BY.name) && described.includes(CREATED_BY),
    },
    skip: !type || !recordId,
  });
  const record = records.data?.recordsByIds[0];
  // A value the viewer may not read arrives empty: a form showing it would save the emptiness over it.
  const names = namedFieldsOf(fieldNames, described, record?.hiddenFields);
  const fields = names.flatMap((name) => described.find((f) => f.name === name) ?? []);
  const values = record && withCreatedBy(record);
  const labels = useLinkedLabels(fields, values && [{ values }]);

  if (types.error && !types.data) return { status: "failed", retry: () => void types.refetch() };
  if (!types.data) return { status: "loading" };
  if (!type) return { status: "refused" };
  const ready = { status: "ready", type, names, fields, labels } as const;
  if (!recordId)
    return blankWithoutId
      ? { ...ready, values: defaultsOf(fields), canUpdate: false, editableFields: [] }
      : { status: "missing" };
  if (records.error && !records.data) {
    return { status: "failed", retry: () => void records.refetch() };
  }
  if (!records.data) return { status: "loading" };
  if (!values) return { status: "missing" };
  const { canUpdate, editableFields } = record.access;
  return { ...ready, values, canUpdate, editableFields };
}

/** A record's values, with who created it under `createdBy` when it was asked for. */
export function withCreatedBy(record: { valuesJson: unknown; createdBy?: unknown }) {
  const values = record.valuesJson as Record<string, unknown>;
  return record.createdBy === undefined ? values : { ...values, createdBy: record.createdBy };
}

/** What a blank form starts with: each field's default, where it has one. */
function defaultsOf(fields: readonly ListField[]): Record<string, unknown> {
  return Object.fromEntries(
    fields.flatMap((field) => (field.default ? [[field.name, field.default]] : [])),
  );
}
