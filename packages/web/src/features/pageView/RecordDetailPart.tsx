import type { ComponentRenderProps } from "@json-render/react";
import { isFieldShown } from "@getbroccoli/sdk/customFields";
import { cn } from "@getbroccoli/web-sdk/ui";
import { use } from "react";

import { FieldValue } from "./FieldValue";
import { idOf } from "./idOf";
import { hasValue } from "./listField";
import { PageSide, SIDE_ROW_CLASSES } from "./pageSide";
import { RecordUnavailable } from "./RecordUnavailable";
import { usePageRecord } from "./usePageRecord";

type Props = { recordType: string; recordId: unknown; fields: string[] };

/**
 * A record's fields that hold a value, each under its label, as the viewer may read them: a field
 * with none is left out, so a request waiting for a decision shows no empty decision lines, and so
 * is one its rule hides for the record's values.
 */
export function RecordDetailPart({ element }: ComponentRenderProps<Props>) {
  const { recordType, recordId, fields } = element.props;
  const inSide = use(PageSide);
  const record = usePageRecord(recordType, idOf(recordId), fields);
  if (record.status !== "ready") return <RecordUnavailable record={record} />;
  const shown = record.fields.filter(
    (field) => hasValue(record.values[field.name]) && isFieldShown(field, record.values),
  );
  // Nothing to say is said as nothing, not as an empty box.
  if (shown.length === 0) return null;
  if (inSide) {
    return (
      <div className={cn("grid text-sm", SIDE_ROW_CLASSES)}>
        {shown.map((field) => (
          <div key={field.name} className="min-w-0">
            <dl className="grid">
              <dt className="min-w-0 wrap-anywhere">{field.label}</dt>
              <dd className="min-w-0 wrap-anywhere">
                <FieldValue
                  field={field}
                  value={record.values[field.name]}
                  labels={record.labels}
                  plain
                  variant="detail"
                />
              </dd>
            </dl>
          </div>
        ))}
      </div>
    );
  }
  return (
    <dl className="grid gap-3 rounded-xl border bg-card p-4 text-sm sm:grid-cols-[10rem_minmax(0,1fr)] sm:gap-x-6">
      {shown.map((field) => (
        // Stacked on a phone, each label sits close above its value; side by side from `sm`.
        <div key={field.name} className="grid min-h-5 gap-0.5 sm:contents">
          <dt className="min-w-0 wrap-anywhere text-muted-foreground">{field.label}</dt>
          <dd className="min-w-0 font-medium wrap-anywhere">
            <FieldValue
              field={field}
              value={record.values[field.name]}
              labels={record.labels}
              variant="detail"
            />
          </dd>
        </div>
      ))}
    </dl>
  );
}
