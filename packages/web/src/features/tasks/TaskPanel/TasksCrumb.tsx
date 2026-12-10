import { CaretLeft } from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";

import { t } from "@/i18n";

/** The page header's crumb, for a panel: `Tasks ›` on wide screens, `‹ Tasks` on a phone. */
export function TasksCrumb() {
  return (
    <nav aria-label={t("shell.breadcrumb")} className="text-[13px] text-muted-foreground">
      <Link
        to="/tasks"
        activeOptions={{ exact: true }}
        className="inline-flex items-center gap-1 hover:text-foreground"
      >
        <CaretLeft aria-hidden size={12} weight="bold" className="md:hidden" />
        {t("tasks.title")}
        <span aria-hidden className="max-md:hidden">
          ›
        </span>
      </Link>
    </nav>
  );
}
