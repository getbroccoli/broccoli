import { useQuery } from "@apollo/client/react";
import { useState } from "react";
import { toast } from "sonner";
import { Button, Checkbox, Skeleton } from "@getbroccoli/web-sdk/ui";

import { LabelRecordCountsDocument, type LabelDetailsFragment } from "@/__generated__/graphql";
import { useLabels, useUpdateLabel } from "@/features/labels";
import { t } from "@/i18n";

import { LabelDialog } from "./LabelDialog";
import { LabelTable } from "./LabelTable";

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
      <p className="text-sm text-muted-foreground">{t("labels.settingsDescription")}</p>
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
