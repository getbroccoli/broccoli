import { Link } from "@tanstack/react-router";
import { buttonVariants } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

import { AuthCard } from "./AuthCard";

export function NotFoundPage() {
  return (
    <AuthCard title={t("notFound.title")} description={t("notFound.description")}>
      <Link to="/" className={buttonVariants()}>
        {t("notFound.back")}
      </Link>
    </AuthCard>
  );
}
