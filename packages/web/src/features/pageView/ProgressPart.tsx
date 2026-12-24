import type { ComponentRenderProps } from "@json-render/react";

import { t } from "@/i18n";

import { idOf } from "./idOf";
import { progressOf } from "./progressOf";
import { RecordUnavailable } from "./RecordUnavailable";
import { usePageRecord } from "./usePageRecord";

type Props = { recordType: string; recordId: unknown; done: string; total: string };

/** One record's number field `done` as a share of its field `total`: a bar and "2 of 30". */
export function ProgressPart({ element }: ComponentRenderProps<Props>) {
  const { recordType, recordId, done, total } = element.props;
  const record = usePageRecord(recordType, idOf(recordId), [done, total]);
  if (record.status !== "ready") return <RecordUnavailable record={record} />;
  const progress = progressOf(record.values[done], record.values[total]);
  if (progress.total === 0) return null;
  const label = record.fields.find(({ name }) => name === done)?.label ?? done;
  const text = t("processes.progress.ofTotal", {
    done: String(progress.done),
    total: String(progress.total),
  });
  return (
    <div className="grid gap-2 rounded-xl border bg-card p-4 text-sm">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <span className="text-muted-foreground">{label}</span>
        <span className="font-medium tabular-nums">{text}</span>
      </div>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={progress.total}
        aria-valuenow={Math.min(progress.done, progress.total)}
        aria-valuetext={text}
        className="h-2 overflow-hidden rounded-full bg-muted"
      >
        <div className="h-full rounded-full bg-primary" style={{ width: `${progress.share}%` }} />
      </div>
    </div>
  );
}
