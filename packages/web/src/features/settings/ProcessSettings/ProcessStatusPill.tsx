import { StatusPill } from "@getbroccoli/web-sdk/ui";

import type { ProcessFieldsFragment } from "@/__generated__/graphql";
import { t } from "@/i18n";

type Props = {
  process: ProcessFieldsFragment;
};

/** Whether a process starts runs, and whether its draft has changes nobody published. */
export function ProcessStatusPill({ process }: Props) {
  if (process.publishedVersion === null) {
    return <StatusPill tone="NEUTRAL">{t("settings.processes.status.draft")}</StatusPill>;
  }
  return (
    <span className="inline-flex flex-wrap gap-1.5">
      <StatusPill tone={process.isOn ? "POSITIVE" : "NEUTRAL"}>
        {t(process.isOn ? "settings.processes.status.on" : "settings.processes.status.off")}
      </StatusPill>
      {process.draftVersion !== null && (
        <StatusPill tone="PENDING">{t("settings.processes.status.changes")}</StatusPill>
      )}
    </span>
  );
}
