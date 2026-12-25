import type { ReactNode } from "react";

import type { BulkChange } from "../../src/domain";
import type { LeftOutAsset } from "../bulkChange";
import { t } from "../i18n";

/** How many assets will change, and how many are left out for each reason. */
export function PreviewCounts({
  change,
  changing,
  leftOut,
}: {
  change: BulkChange;
  changing: number;
  leftOut: LeftOutAsset[];
}) {
  const total = changing + leftOut.length;
  const reasons = [...Map.groupBy(leftOut, ({ reason }) => reason)].map(
    ([reason, each]) => `${each.length} ${t(`bulk.reason.${reason}`)}`,
  );
  return (
    <div role="status" className="rounded-xl border border-border bg-muted/40 px-4 py-3 text-sm">
      <p className="font-medium">
        {t(total === 1 ? `bulk.count.${change}.one` : `bulk.count.${change}`, {
          count: String(changing),
          total: String(total),
        })}
      </p>
      {reasons.length > 0 && (
        <p className="pt-1 text-muted-foreground">
          {t("bulk.leftOut.counts", { reasons: reasons.join(", ") })}
        </p>
      )}
    </div>
  );
}

/** The assets by name: those left out, each with its reason, then those that change. */
export function PreviewLists({
  changing,
  leftOut,
}: {
  changing: { id: string; title: string }[];
  leftOut: LeftOutAsset[];
}) {
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-6">
      {leftOut.length > 0 && (
        <AssetList title={t("bulk.leftOut", { count: String(leftOut.length) })}>
          {leftOut.map(({ id, title, reason }) => (
            <AssetLine key={id} title={title} note={t(`bulk.reason.${reason}`)} />
          ))}
        </AssetList>
      )}
      {changing.length > 0 && (
        <AssetList title={t("bulk.changing", { count: String(changing.length) })}>
          {changing.map(({ id, title }) => (
            <AssetLine key={id} title={title} />
          ))}
        </AssetList>
      )}
    </div>
  );
}

function AssetList({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="pb-2 text-sm leading-none font-semibold">{title}</h2>
      <ul className="divide-y divide-border rounded-xl border border-border">{children}</ul>
    </section>
  );
}

function AssetLine({ title, note }: { title: string; note?: string }) {
  return (
    <li className="flex justify-between gap-4 px-4 py-2.5 text-sm">
      <span className="min-w-0 break-words">{title}</span>
      {note && <span className="shrink-0 text-muted-foreground">{note}</span>}
    </li>
  );
}
