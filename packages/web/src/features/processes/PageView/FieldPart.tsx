import type { ComponentRenderProps } from "@json-render/react";

import { FieldValue } from "./FieldValue";
import { idOf } from "./idOf";
import { usePageRecord } from "./usePageRecord";

type Props = { recordType: string; recordId: unknown; field: string };

/** One field of a record under its label; nothing while it loads or when the viewer cannot read it. */
export function FieldPart({ element }: ComponentRenderProps<Props>) {
  const { recordType, recordId, field: name } = element.props;
  const record = usePageRecord(recordType, idOf(recordId), [name]);
  if (record.status !== "ready") return null;
  const [field] = record.fields;
  return (
    field && (
      <dl className="flex flex-col gap-0.5 text-sm">
        <dt className="text-muted-foreground">{field.label}</dt>
        <dd className="font-medium">
          <FieldValue
            field={field}
            value={record.values[name]}
            labels={record.labels}
            variant="detail"
          />
        </dd>
      </dl>
    )
  );
}
