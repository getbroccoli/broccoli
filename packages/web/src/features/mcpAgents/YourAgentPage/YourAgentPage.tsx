import { useQuery } from "@apollo/client/react";

import { YourAgentDocument } from "@/__generated__/graphql";
import { t } from "@/i18n";
import { PageHeader } from "@/shell";

import { ConnectAgentBlock } from "./ConnectAgentBlock";
import { ConnectedAgentCard } from "./ConnectedAgentCard";
import { LastEndingNote } from "./LastEndingNote";
import { useAgentActivityRefresh } from "./useAgentActivityLive";

/** Where a person connects their own agent, sees it connected, and disconnects it. */
export function YourAgentPage() {
  const { data, error, loading, refetch } = useQuery(YourAgentDocument, {
    // A call received during loading needs a fresh read even as the previous request settles.
    context: { queryDeduplication: false },
  });
  useAgentActivityRefresh(loading, refetch);
  const connection = data?.myAgentConnection;
  const ending = data?.myLastEndedAgentConnection;
  const me = data?.me;
  const employee = me?.employee;
  const personName = employee ? `${employee.firstName} ${employee.lastName}` : (me?.email ?? "");

  return (
    <div className="flex max-w-2xl flex-col">
      <PageHeader title={t("mcpAgents.page.title")} description={t("mcpAgents.page.description")} />
      {error && !data && (
        <p role="alert" className="text-sm text-destructive">
          {t("mcpAgents.page.failed")}
        </p>
      )}
      {data && connection && me && (
        <ConnectedAgentCard key={connection.id} connection={connection} personName={personName} />
      )}
      {/* An agent connection stays the signed-in user's own, so it can't be made as someone else. */}
      {me?.actingAs && (
        <p className="text-sm text-muted-foreground">{t("mcpAgents.page.acting")}</p>
      )}
      {data && !connection && !me?.actingAs && (
        <div className="flex flex-col gap-6">
          {ending && <LastEndingNote ending={ending} />}
          <ConnectAgentBlock lastClient={ending?.clientName} />
        </div>
      )}
    </div>
  );
}
