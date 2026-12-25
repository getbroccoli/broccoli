import { Link } from "@tanstack/react-router";
import { useViewer } from "@getbroccoli/web-sdk/people";
import { Button, Popover, PopoverContent, PopoverTrigger } from "@getbroccoli/web-sdk/ui";
import { useRef, useState } from "react";

import { t } from "@/i18n";
import { ChipFieldTrigger } from "@/lib/ChipFieldTrigger";

import { LabelChips } from "../LabelChips";
import { LabelChoices, type LabelTarget } from "./LabelChoices";

type Props = {
  record: LabelTarget;
  /** The ids of the labels the record holds. */
  labelIds: readonly string[];
  /** Whether the viewer may change the record's labels, and so may create one here. */
  canChange: boolean;
  /** Reads the record's labels again after a change; a list cell's save reads its rows itself. */
  refetch?: () => Promise<unknown>;
  /** Whether the button looks like a form field, for a dialog; a row or list cell shows it bare. */
  bordered?: boolean;
};

/**
 * A record's labels as the button that changes them: a click opens a search over the shared
 * labels, with a new label named from it, and a way to manage labels for a saved record.
 */
export function RecordLabelPicker({ record, labelIds, canChange, refetch, bordered }: Props) {
  const [open, setOpen] = useState(false);
  const [refresh, setRefresh] = useState<"loading" | "ready" | "failed">("ready");
  const latestRefresh = useRef<Promise<unknown> | null>(null);
  const [pendingSave, setPendingSave] = useState<Promise<unknown> | null>(null);
  // A record not saved yet has a form open, which leaving for the settings would lose.
  const leavesForm = "onChoose" in record;
  const mayManage = useViewer().operations.includes("MANAGE_LABELS") && !leavesForm;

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
          <ChipFieldTrigger
            label={t("labels.editRecord")}
            className={bordered ? BORDERED : undefined}
          >
            {labelIds.length ? (
              <LabelChips ids={labelIds} />
            ) : (
              <span className="text-muted-foreground">{t("labels.addRecord")}</span>
            )}
          </ChipFieldTrigger>
        }
      />
      {/* Aligned to the trigger's end, so a picker beside the page's edge stays inside the card. */}
      <PopoverContent align="end" className="w-72 p-0" aria-label={t("labels.editRecord")}>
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
        {/* Not while loading, or it is the only stop and takes the focus the search is due. */}
        {mayManage && refresh !== "loading" && (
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

const BORDERED = "ml-0 min-h-9 rounded-lg border border-input bg-background px-2.5";
