import { BackToReview } from "@getbroccoli/web-sdk/setup";
import type { SetupInviteSearch } from "@getbroccoli/web-sdk/setup";
import { ArrowLeft } from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import { buttonVariants, cn } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

import type { SetupPath } from "./SetupLayout";

type Props = {
  previous: SetupPath | undefined;
  /** Whether going back must reopen the import review, which Approve closed. */
  reopensReview: boolean;
  /** Carried to the page before when it reads what the owner chose, such as Who. */
  search?: SetupInviteSearch;
};

/**
 * "Back" from a setup page: to the page before, or reopening the import review when that page
 * belongs to the import step.
 */
export function BackFromSetup({ previous, reopensReview, search }: Props) {
  if (!previous) {
    return null;
  }
  if (reopensReview) {
    return <BackToReview to={previous} />;
  }
  return (
    <Link
      to={previous}
      search={search}
      className={cn(buttonVariants({ variant: "ghost", size: "lg" }), "h-10 gap-2 px-3")}
    >
      <ArrowLeft aria-hidden />
      {t("setup.back")}
    </Link>
  );
}
