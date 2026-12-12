import { useQuery } from "@apollo/client/react";
import { useState } from "react";
import { toast } from "sonner";
import { Button, Checkbox, Skeleton } from "@getbroccoli/web-sdk/ui";

import { LabelRecordCountsDocument, type LabelDetailsFragment } from "@/__generated__/graphql";
import { LabelChip, useLabels, useUpdateLabel } from "@/features/labels";
import { t } from "@/i18n";

import { LabelDialog } from "./LabelDialog";

export function LabelSettings() {
  const catalogue = useLabels();
  const counts = useQuery(LabelRecordCountsDocument, {
    // Counts can change on a record page while Settings is closed.
    fetchPolicy: "cache-and-network",
  });
  const [showArchived, setShowArchived] = useState(false);
  const [editing, setEditing] = useState<LabelDetailsFragment | null>();
  const [updateLabel, updating] = useUpdateLabel();
  const byId = new Map(
    counts.data?.labelRecordCounts.map(({ labelId, count }) => [labelId, count]),
  );
  const labels = catalogue.data?.labels.filter(({ archived }) => showArchived || !archived);
  const archive = async ({ id, archived }: LabelDetailsFragment) => {
    try {
      await updateLabel({ variables: { input: { id, archived: !archived } } });
    } catch {
      toast.error(t("labels.saveFailed"));
    }
  };

  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="flex items-center gap-2 text-sm">
          <Checkbox checked={showArchived} onCheckedChange={setShowArchived} />
          {t("labels.showArchived")}
        </label>
        <Button type="button" variant="outline" onClick={() => setEditing(null)}>
          {t("labels.new")}
        </Button>
      </div>
      {catalogue.error || counts.error ? (
        <div role="alert" className="flex items-center gap-3 text-sm text-destructive">
          {t("labels.loadFailed")}
          <Button
            type="button"
            variant="outline"
            onClick={() => void Promise.allSettled([catalogue.refetch(), counts.refetch()])}
          >
            {t("labels.retry")}
          </Button>
        </div>
      ) : labels && counts.data ? (
        <LabelTable
          labels={labels}
          counts={byId}
          onEdit={setEditing}
          onArchive={(label) => void archive(label)}
          updating={updating.loading}
        />
      ) : (
        <Skeleton className="h-48 rounded-xl" />
      )}
      {editing !== undefined && (
        <LabelDialog label={editing} onClose={() => setEditing(undefined)} />
      )}
    </section>
  );
}

type TableProps = {
  labels: readonly LabelDetailsFragment[];
  counts: ReadonlyMap<string, number>;
  onEdit: (label: LabelDetailsFragment) => void;
  onArchive: (label: LabelDetailsFragment) => void;
  updating: boolean;
};

function LabelTable({ labels, counts, onEdit, onArchive, updating }: TableProps) {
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
              <th scope="row" className="px-4 py-3 text-left">
                <LabelChip {...label} />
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
