import { Button } from "@getbroccoli/web-sdk/ui";

import type { LabelDetailsFragment } from "@/__generated__/graphql";
import { LabelChip } from "@/features/labels";
import { t } from "@/i18n";

type Props = {
  labels: readonly LabelDetailsFragment[];
  counts: ReadonlyMap<string, number>;
  onEdit: (label: LabelDetailsFragment) => void;
  onArchive: (label: LabelDetailsFragment) => void;
  updating: boolean;
};

export function LabelTable({ labels, counts, onEdit, onArchive, updating }: Props) {
  if (!labels.length) {
    return (
      <p className="rounded-xl border border-border px-4 py-3 text-sm text-muted-foreground">
        {t("labels.empty")}
      </p>
    );
  }
  return (
    <div className="overflow-x-auto rounded-xl border border-border">
      <table className="w-full min-w-[36rem] text-sm">
        <thead className="border-b border-border bg-muted/60 text-left">
          <tr>
            <th scope="col" className="px-4 py-3 font-medium">
              {t("labels.name")}
            </th>
            <th scope="col" className="px-4 py-3 font-medium">
              {t("labels.colour")}
            </th>
            <th scope="col" className="px-4 py-3 font-medium">
              {t("labels.description")}
            </th>
            <th scope="col" className="px-4 py-3 text-right font-medium">
              {t("labels.records")}
            </th>
            <th scope="col" className="px-4 py-3">
              <span className="sr-only">{t("labels.actions")}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {labels.map((label) => (
            <tr key={label.id} className="border-b border-border last:border-0">
              <th scope="row" className="min-w-36 px-4 py-3 text-left">
                <LabelChip id={label.id} />
              </th>
              <td className="px-4 py-3">{t(`labels.colour.${label.colour}`)}</td>
              <td className="px-4 py-3 text-muted-foreground [overflow-wrap:anywhere]">
                {label.description}
              </td>
              <td className="px-4 py-3 text-right tabular-nums">{counts.get(label.id) ?? 0}</td>
              <td className="px-4 py-3">
                <div className="flex justify-end gap-1">
                  <Button type="button" variant="ghost" size="sm" onClick={() => onEdit(label)}>
                    {t("labels.edit")}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={updating}
                    onClick={() => onArchive(label)}
                  >
                    {t(label.archived ? "labels.unarchive" : "labels.archive")}
                  </Button>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
