import { type ReactNode, useState } from "react";
import { CaretDown } from "@phosphor-icons/react";
import { toast } from "sonner";
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@getbroccoli/web-sdk/ui";

import { t } from "../i18n";
import type { ManagementSearch } from "../managementSearch";

import { claimExportOf } from "./claimExport";
import { linesQueryOf, type ClaimViewName } from "./claimFilters";
import { downloadClaims, downloadLines } from "./downloadClaimFile";
import { ExportEntryText } from "./ExportEntryText";

type Props = {
  search: ManagementSearch;
  view: ClaimViewName;
  /** The entries for exports in other formats; null when there are none. */
  otherFormats: ReactNode;
};

/** Exports the claims this view and its filters show. */
export function ClaimExportMenu({ search, view, otherFormats }: Props) {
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
            <CaretDown aria-hidden />
          </Button>
        }
      />
      <DropdownMenuContent align="end" className="w-max max-md:[&_[role=menuitem]]:min-h-11">
        <DropdownMenuItem onClick={() => run(() => downloadClaims(claimExportOf(search, view)))}>
          <ExportEntryText
            text={t("management.export.claims")}
            hint={t("management.export.claimsHint")}
          />
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => run(() => downloadLines(lines))}>
          <ExportEntryText
            text={t("management.export.lines")}
            hint={t("management.export.linesHint")}
          />
        </DropdownMenuItem>
        {otherFormats && (
          <>
            <DropdownMenuSeparator />
            {otherFormats}
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
