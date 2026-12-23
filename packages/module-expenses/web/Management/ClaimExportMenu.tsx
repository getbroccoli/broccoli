import { useState } from "react";
import { toast } from "sonner";
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@getbroccoli/web-sdk/ui";

import { t } from "../i18n";
import type { ManagementSearch } from "../managementSearch";

import { claimExportOf } from "./claimExport";
import { linesQueryOf, type ClaimViewName } from "./claimFilters";
import { downloadClaims, downloadLines } from "./downloadClaimFile";

type Props = {
  search: ManagementSearch;
  view: ClaimViewName;
};

/** Export CSV for the claims this view and its filters show. */
export function ClaimExportMenu({ search, view }: Props) {
  const [busy, setBusy] = useState(false);
  const run = (download: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    void download()
      .catch((error: unknown) => {
        toast.error(error instanceof Error ? error.message : t("management.export.failed"));
      })
      .finally(() => setBusy(false));
  };
  const lines = linesQueryOf(search, view);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button size="sm" disabled={busy}>
            {t("management.export")}
          </Button>
        }
      />
      <DropdownMenuContent align="end" className="w-max">
        <DropdownMenuItem
          className="whitespace-nowrap"
          onClick={() => run(() => downloadClaims(claimExportOf(search, view)))}
        >
          {t("management.export.claims")}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => run(() => downloadLines(lines))}>
          <span className="flex flex-col items-start">
            <span className="whitespace-nowrap">{t("management.export.lines")}</span>
            <span className="text-xs text-muted-foreground">
              {t("management.export.linesHint")}
            </span>
          </span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
