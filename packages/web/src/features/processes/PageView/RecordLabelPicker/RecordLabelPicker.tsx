import { useRef, useState } from "react";
import { Button, Popover, PopoverContent, PopoverTrigger } from "@getbroccoli/web-sdk/ui";

import type { LabelDetailsFragment } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { LabelChoices } from "./LabelChoices";

type Props = {
  record: { recordType: string; recordId: string };
  labels: readonly LabelDetailsFragment[];
  refetch: () => Promise<unknown>;
};

export function RecordLabelPicker({ record, labels, refetch }: Props) {
  const [open, setOpen] = useState(false);
  const [refresh, setRefresh] = useState<"loading" | "ready" | "failed">("loading");
  const latestRefresh = useRef<Promise<unknown> | null>(null);
  const [pendingSave, setPendingSave] = useState<Promise<unknown> | null>(null);

  async function refreshLabels() {
    setRefresh("loading");
    // Let an earlier refresh settle so Apollo sends a new request on reopen.
    const request: Promise<unknown> = Promise.allSettled([latestRefresh.current, pendingSave]).then(
      () => (latestRefresh.current === request ? refetch() : undefined),
    );
    latestRefresh.current = request;
    let status: "ready" | "failed" = "ready";
    try {
      await request;
    } catch {
      status = "failed";
    }
    if (latestRefresh.current !== request) return;
    latestRefresh.current = null;
    setRefresh(status);
  }

  function save(write: () => Promise<unknown>) {
    if (pendingSave) return;
    const pending = write();
    setPendingSave(pending);
    const settled = () => setPendingSave(null);
    void pending.then(settled, settled);
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) void refreshLabels();
      }}
    >
      <PopoverTrigger render={<Button type="button" variant="outline" size="sm" />}>
        {t("labels.editRecord")}
      </PopoverTrigger>
      <PopoverContent className="w-72" aria-label={t("labels.editRecord")}>
        {open && refresh === "loading" && (
          <p role="status" className="text-sm text-muted-foreground">
            {t("labels.loading")}
          </p>
        )}
        {open && refresh === "failed" && (
          <div className="flex items-center justify-between gap-2">
            <p role="alert" className="text-sm text-destructive">
              {t("labels.loadFailed")}
            </p>
            <Button type="button" variant="outline" size="sm" onClick={() => void refreshLabels()}>
              {t("labels.retry")}
            </Button>
          </div>
        )}
        {open && refresh === "ready" && (
          <LabelChoices record={record} labels={labels} busy={pendingSave !== null} save={save} />
        )}
      </PopoverContent>
    </Popover>
  );
}
