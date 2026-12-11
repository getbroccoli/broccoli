import { useQuery } from "@apollo/client/react";
import { Link, useRouteContext } from "@tanstack/react-router";
import { Card } from "@getbroccoli/web-sdk/ui";

import { MyTasksDocument } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { decidedForYou } from "./decidedForYou";

/** What was decided for the signed-in person this week, the reason with it; no card when nothing was. */
export function DecidedForYouCard() {
  const { me } = useRouteContext({ from: "/_authenticated" });
  // The tasks needs-you reads already carry these; this reads the same data from the cache.
  const { data } = useQuery(MyTasksDocument, { fetchPolicy: "cache-first" });
  const decided = decidedForYou(
    data?.myTasks.resolvedRecently ?? [],
    me.employee?.id ?? null,
    new Date(),
  );
  if (decided.length === 0) return null;
  return (
    <Card title={t("today.decidedForYou.title")}>
      <ul className="flex flex-col gap-3">
        {decided.map(({ task, entry, comment }) => (
          <li key={task.id} className="text-sm">
            <Link
              to="/tasks/$taskId"
              params={{ taskId: task.id }}
              className="font-medium hover:underline"
            >
              {entry}
            </Link>
            {comment && <span className="text-muted-foreground"> · {comment}</span>}
          </li>
        ))}
      </ul>
    </Card>
  );
}
