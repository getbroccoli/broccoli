import { useQuery } from "@apollo/client/react";
import { weekdayDay } from "@getbroccoli/web-sdk/format";
import { Avatar } from "@getbroccoli/web-sdk/people";
import { fortnightFrom, LoadFailed } from "@getbroccoli/web-sdk/today";
import { Card } from "@getbroccoli/web-sdk/ui";

import { TodayComingUpDocument } from "@/__generated__/graphql";
import { t } from "@/i18n";

/** Who starts and whose work anniversary falls in the next two weeks; nothing when there is none. */
export function ComingUpCard({ today }: { today: string }) {
  const { data, error, refetch } = useQuery(TodayComingUpDocument, {
    variables: fortnightFrom(today),
    // A start date saved in this tab changes it without a nudge.
    fetchPolicy: "cache-and-network",
    context: { readAgainOn: ["employee"] },
  });
  if (!data) {
    return (
      error && (
        <Card title={t("today.comingUp.title")}>
          <LoadFailed onRetry={() => void refetch()} />
        </Card>
      )
    );
  }
  const events = data.workAnniversaries.edges.map(({ node }) => node);
  if (events.length === 0) return null;
  return (
    <Card title={t("today.comingUp.title")}>
      <ul className="flex flex-col gap-3">
        {events.map(({ date, years, employee }) => (
          <li key={employee.id} className="flex items-center gap-3">
            <Avatar
              url={employee.avatarUrl}
              firstName={employee.firstName}
              lastName={employee.lastName}
            />
            <div className="grid min-w-0 flex-1 gap-0.5">
              <span className="truncate text-sm font-medium">
                {employee.firstName} {employee.lastName}
              </span>
              <span className="truncate text-xs text-muted-foreground">{whatHappens(years)}</span>
            </div>
            <span className="text-sm whitespace-nowrap">{weekdayDay(date)}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function whatHappens(years: number): string {
  if (years === 0) return t("today.comingUp.starts");
  return t(years === 1 ? "today.comingUp.year" : "today.comingUp.years", { count: String(years) });
}
