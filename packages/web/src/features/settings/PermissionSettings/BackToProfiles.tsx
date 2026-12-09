import { CaretLeft } from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";

import { t } from "@/i18n";

/** A profile page's way back to the list; the unsaved-changes blocker asks before it leaves. */
export function BackToProfiles() {
  return (
    <Link
      to="/settings/permissions"
      className="inline-flex items-center gap-1 self-start text-[13px] text-muted-foreground transition-colors hover:text-foreground"
    >
      <CaretLeft aria-hidden size={12} weight="bold" />
      {t("settings.permissions.back")}
    </Link>
  );
}
