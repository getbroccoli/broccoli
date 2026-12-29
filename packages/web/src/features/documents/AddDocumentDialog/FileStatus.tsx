import { CheckCircle, CircleNotch } from "@phosphor-icons/react";

import { t } from "@/i18n";

import type { ChosenFile } from "./addFiles";

type Props = {
  status: ChosenFile["status"];
};

/** How far a file's upload is: waiting, being added or added. */
export function FileStatus({ status }: Props) {
  if (status === "adding") {
    return (
      <span className="flex shrink-0 items-center gap-1.5 text-[13px]">
        <CircleNotch size={16} aria-hidden className="motion-safe:animate-spin" />
        {t("documents.add.adding")}
      </span>
    );
  }
  return (
    <span className="flex shrink-0 items-center gap-1.5 text-[13px] text-muted-foreground">
      {status === "added" && <CheckCircle size={16} aria-hidden className="text-brand" />}
      {status === "added" ? t("documents.add.fileAdded") : t("documents.add.waiting")}
    </span>
  );
}
