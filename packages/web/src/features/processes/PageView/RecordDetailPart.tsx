import type { ComponentRenderProps } from "@json-render/react";
import { FileX, LockSimple, WarningCircle } from "@phosphor-icons/react";
import { Button, Skeleton, TableState } from "@broccoli/web-sdk/ui";

import { t } from "@/i18n";

import { FieldValue } from "./FieldValue";
import { idOf } from "./idOf";
import { usePageRecord } from "./usePageRecord";

type Props = { recordType: string; recordId: unknown; fields: string[] };

/** A record's fields, each under its label, as the viewer may read them. */
export function RecordDetailPart({ element }: ComponentRenderProps<Props>) {
  const { recordType, recordId, fields } = element.props;
  const record = usePageRecord(recordType, idOf(recordId), fields);
  switch (record.status) {
    case "loading":
      return <Skeleton className="h-24 w-full rounded-xl" />;
    case "refused":
      return <TableState icon={LockSimple} title={t("processes.record.refused")} />;
    case "missing":
      return <TableState icon={FileX} title={t("processes.record.missing")} />;
    case "failed":
      return (
        <TableState
          icon={WarningCircle}
          isError
          title={t("processes.record.loadFailed")}
          action={
            <Button variant="outline" size="sm" onClick={record.retry}>
              {t("processes.list.retry")}
            </Button>
          }
        />
      );
    case "ready":
      return (
        <dl className="grid gap-3 rounded-xl border bg-card p-4 text-sm sm:grid-cols-[10rem_minmax(0,1fr)] sm:gap-x-6">
          {record.fields.map((field) => (
            // Stacked on a phone, each label sits close above its value; side by side from `sm`.
            <div key={field.name} className="grid min-h-5 gap-0.5 sm:contents">
              <dt className="text-muted-foreground">{field.label}</dt>
              <dd className="min-w-0 font-medium">
                <FieldValue
                  field={field}
                  value={record.values[field.name]}
                  labels={record.labels}
                />
              </dd>
            </div>
          ))}
        </dl>
      );
  }
}
