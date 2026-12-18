import { useQuery } from "@getbroccoli/web-sdk/data";
import { formatMoneyValue, weekdayDay } from "@getbroccoli/web-sdk/format";
import { useParams } from "@getbroccoli/web-sdk/router";
import { Skeleton, StatusPill } from "@getbroccoli/web-sdk/ui";
import type { ReactNode } from "react";

import { ExpenseClaimDocument } from "../__generated__/graphql";
import { claimTitle } from "../expenseText";
import { t } from "../i18n";

import { ClaimExpenses } from "./ClaimExpenses";
import { WithdrawClaimButton } from "./WithdrawClaimButton";

/** One of the person's claims: its expenses and where it stands; withdrawn while submitted. */
export function ClaimPage() {
  // Typed here, not by the app's router, so the module also checks on its own.
  const { claimId }: { claimId: string } = useParams({
    from: "/_authenticated/expenses/claims/$claimId",
  });
  const { data, loading } = useQuery(ExpenseClaimDocument, {
    variables: { id: claimId },
  });
  const claim = data?.expenseClaim;
  if (!claim) {
    return loading ? (
      <Skeleton className="h-[400px] rounded-xl" />
    ) : (
      <p className="text-sm text-muted-foreground">{t("claim.notFound")}</p>
    );
  }
  const title = claimTitle(claim);
  const submitted = weekdayDay(claim.submittedAt.slice(0, 10));

  return (
    <>
      <header className="flex flex-wrap items-start justify-between gap-3 pb-6">
        <title>{`${title} · ${t("app.name")}`}</title>
        <div className="flex min-w-0 flex-col gap-1">
          <h1
            tabIndex={-1}
            className="text-[26px] leading-tight font-semibold tracking-tight [overflow-wrap:anywhere] outline-none"
          >
            {title}
          </h1>
          <p className="text-sm text-muted-foreground">
            {t("claim.subtitle", { date: submitted })}
          </p>
        </div>
        {claim.status === "SUBMITTED" && <WithdrawClaimButton claimId={claim.id} />}
      </header>
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <section aria-labelledby="claim-expenses" className="flex min-w-0 flex-col gap-3">
          <h2 id="claim-expenses" className="text-[15px] font-semibold">
            {t("claim.expenses")}
          </h2>
          {claim.expenses.length > 0 ? (
            <ClaimExpenses expenses={claim.expenses} />
          ) : (
            <p className="text-sm text-muted-foreground">{t("claim.noExpenses")}</p>
          )}
        </section>
        <dl className="flex flex-col gap-4 text-sm lg:order-none">
          <Fact label={t("claim.status")}>
            <StatusPill tone={claim.status === "SUBMITTED" ? "PENDING" : "NEUTRAL"}>
              {t(`expenses.claimStatus.${claim.status}`)}
            </StatusPill>
          </Fact>
          <Fact label={t("claim.submitted")}>{submitted}</Fact>
          <Fact label={t("claim.submittedTotal")}>{formatMoneyValue(claim.total)}</Fact>
        </dl>
      </div>
    </>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[9rem_1fr] items-center gap-2">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="tabular-nums">{children}</dd>
    </div>
  );
}
