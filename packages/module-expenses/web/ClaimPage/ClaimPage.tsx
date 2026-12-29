import { useQuery } from "@getbroccoli/web-sdk/data";
import { formatMoneyValue } from "@getbroccoli/web-sdk/format";
import { useParams } from "@getbroccoli/web-sdk/router";
import { useViewer } from "@getbroccoli/web-sdk/people";
import { Notice, Skeleton } from "@getbroccoli/web-sdk/ui";
import type { ReactNode } from "react";

import { ExpenseClaimDocument } from "../__generated__/graphql";
import { claimWait } from "../claimWait";
import { claimMoney, claimTitle, submittedDay } from "../expenseText";
import { payerNames, personName, usePayPeople } from "../Management/payPeople";
import { ownClaimNote } from "../ownClaimText";
import { paidClaimFacts } from "../payText";
import { t } from "../i18n";
import { ClaimStatusPill } from "../ClaimStatusPill";
import { ExpenseOwner } from "../ExpenseOwner";
import { NotFound } from "../NotFound";
import { loadFailedNotice } from "../tableNotes";

import { ClaimExpenses } from "./ClaimExpenses";
import { FinanceClaimActions } from "./FinanceClaimActions";
import { MissingBankNotice } from "./MissingBankNotice";
import { WithdrawClaimButton } from "./WithdrawClaimButton";

/**
 * A claim: its expenses, where each stands and what is to pay; its employee withdraws it while
 * submitted.
 */
export function ClaimPage() {
  // Typed here, not by the app's router, so the module also checks on its own.
  const { claimId }: { claimId: string } = useParams({
    from: "/_authenticated/expenses/claims/$claimId",
  });
  const viewer = useViewer();
  const { data, loading, error, refetch } = useQuery(ExpenseClaimDocument, {
    variables: { id: claimId },
  });
  const claim = data?.expenseClaim;
  const holderId = claim?.approvalHolder?.employeeId;
  const own = !!claim && claim.employeeId === viewer.employee?.id;
  // Only the person's own claim asks for their bank details.
  const ownToPayId = own && claim.status === "TO_PAY" ? claim.employeeId : null;
  const { people, namesReady } = usePayPeople([
    holderId,
    ownToPayId,
    ...(claim?.paidByColleagueIds ?? []),
  ]);
  if (!claim) {
    return loading ? (
      <Skeleton className="h-[400px] rounded-xl" />
    ) : (
      (loadFailedNotice(error, refetch) ?? <NotFound text={t("claim.notFound")} />)
    );
  }
  const title = claimTitle(claim);
  const submitted = submittedDay(claim.submittedAt);
  const money = claimMoney(claim);
  const paid = paidClaimFacts(claim);
  const wait = claimWait(claim, namesReady ? personName(people.get(holderId ?? "")) : null);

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
            <ExpenseOwner employeeId={claim.employeeId} />
            {t("claim.subtitle", { date: submitted })}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {claim.status === "SUBMITTED" && own && <WithdrawClaimButton claimId={claim.id} />}
          <FinanceClaimActions claim={claim} />
        </div>
      </header>
      {ownToPayId && people.get(ownToPayId)?.bank === null && (
        <MissingBankNotice employeeId={ownToPayId} />
      )}
      {claim.paidByColleagueIds && namesReady && (
        <Notice className="mb-6">
          {ownClaimNote(payerNames(claim.paidByColleagueIds, people))}
        </Notice>
      )}
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <section aria-labelledby="claim-expenses" className="flex min-w-0 flex-col gap-3">
          <h2 id="claim-expenses" className="text-[15px] font-semibold">
            {t("claim.expenses")}
          </h2>
          {claim.expenses.length > 0 ? (
            <ClaimExpenses expenses={claim.expenses} />
          ) : (
            <p className="rounded-xl border border-border px-4 py-3 text-sm text-muted-foreground">
              {t("claim.noExpenses")}
            </p>
          )}
        </section>
        <dl className="flex flex-col gap-4 text-sm lg:order-none">
          <Fact label={t("claim.status")}>
            <ClaimStatusPill status={claim.status} />
          </Fact>
          {wait && !paid && (
            <Fact label={t("claim.waitingFor")}>
              {[wait.who, wait.when].filter(Boolean).join(", ")}
            </Fact>
          )}
          <Fact label={t("claim.submitted")}>{submitted}</Fact>
          {paid && (
            <>
              <Fact label={t("claim.paidOn")}>{paid.paidOn}</Fact>
              <Fact label={t("claim.method")}>{paid.method}</Fact>
              {paid.reference && <Fact label={t("claim.reference")}>{paid.reference}</Fact>}
            </>
          )}
          <Fact label={t("claim.submittedTotal")}>{formatMoneyValue(money.submitted)}</Fact>
          {money.rejected && (
            <Fact label={t("claim.rejected")}>{formatMoneyValue(money.rejected)}</Fact>
          )}
          {money.paid && <Fact label={t("claim.paid")}>{formatMoneyValue(money.paid)}</Fact>}
          {money.toPay && <Fact label={t("claim.toPay")}>{formatMoneyValue(money.toPay)}</Fact>}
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
