import { Link } from "@tanstack/react-router";
import { useViewer } from "@getbroccoli/web-sdk/people";
import { Button, Popover, PopoverContent, PopoverTrigger } from "@getbroccoli/web-sdk/ui";
import { PencilSimple } from "@phosphor-icons/react";
import { useRef, useState } from "react";

import { LabelChips } from "@/features/labels";
import { t } from "@/i18n";

import { LabelChoices } from "./LabelChoices";

type Props = {
  record: { recordType: string; recordId: string };
  /** The ids of the labels the record holds. */
  labelIds: readonly string[];
  /** Whether the viewer may change the record's labels, and so may create one here. */
  canChange: boolean;
  /** Reads the record's labels again after a change; a list cell's save reads its rows itself. */
  refetch?: () => Promise<unknown>;
};

/**
 * A record's labels as the button that changes them: a click opens a search over the shared
 * labels, with a new label named from it, and a way to manage labels.
 */
export function RecordLabelPicker({ record, labelIds, canChange, refetch }: Props) {
  const [open, setOpen] = useState(false);
  const [refresh, setRefresh] = useState<"loading" | "ready" | "failed">("ready");
  const latestRefresh = useRef<Promise<unknown> | null>(null);
  const [pendingSave, setPendingSave] = useState<Promise<unknown> | null>(null);
  const mayManage = useViewer().operations.includes("MANAGE_LABELS");

  async function refreshLabels() {
    if (!refetch) return;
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
      <PopoverTrigger
        render={
          <button
            type="button"
            aria-label={t("labels.editRecord")}
            className="group/field flex w-full min-w-0 items-center gap-2 rounded-md px-1.5 py-1 text-left hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
          >
            <span className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
              {labelIds.length ? (
                <LabelChips ids={labelIds} />
              ) : (
                <span className="text-sm text-muted-foreground">{t("labels.addRecord")}</span>
              )}
            </span>
            <PencilSimple
              aria-hidden
              className="size-3.5 shrink-0 text-muted-foreground opacity-0 group-hover/field:opacity-100 group-focus-visible/field:opacity-100"
            />
          </button>
        }
      />
      <PopoverContent className="w-72 p-0" aria-label={t("labels.editRecord")}>
        <div className="p-2.5">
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
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void refreshLabels()}
              >
                {t("labels.retry")}
              </Button>
            </div>
          )}
          {open && refresh === "ready" && (
            <LabelChoices
              record={record}
              selectedIds={labelIds}
              canChange={canChange}
              busy={pendingSave !== null}
              save={save}
            />
          )}
        </div>
        {mayManage && (
          <div className="border-t border-border p-1">
            <Link
              to="/settings/labels"
              className="flex rounded-md px-2 py-1.5 text-sm hover:bg-muted"
            >
              {t("labels.manage")}
            </Link>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}
