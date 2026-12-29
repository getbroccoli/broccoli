import { FileX } from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import { buttonVariants, TableState } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

/** Page not found inside the app shell, where the menu stays; `NotFoundPage` fills a bare screen. */
export function AppPageNotFound() {
  return (
    <TableState
      icon={FileX}
      title={t("notFound.title")}
      detail={t("notFound.description")}
      action={
        <Link to="/" className={buttonVariants({ variant: "outline", size: "sm" })}>
          {t("notFound.back")}
        </Link>
      }
    />
  );
}
