import { useQuery } from "@apollo/client/react";
import { Skeleton } from "@getbroccoli/web-sdk/ui";

import { AgentPluginsDocument } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { PluginsLoadFailed } from "./PluginsLoadFailed";
import { TeamPluginCard } from "./TeamPluginCard";

/** Workspace admins set Claude and ChatGPT up once, so their team only signs in. */
export function AgentPluginSettings() {
  const { data, error, refetch } = useQuery(AgentPluginsDocument);
  if (window.location.protocol !== "https:") return null;
  const address = `${window.location.origin}/api/mcp`;
  return (
    <section aria-labelledby="plugin-settings" className="flex flex-col gap-4 pt-2">
      <div>
        <h3 id="plugin-settings" className="text-[15px] font-semibold">
          {t("mcpAgents.plugin.title")}
        </h3>
        <p className="text-sm text-muted-foreground">{t("mcpAgents.plugin.once")}</p>
      </div>
      {data ? (
        <>
          <TeamPluginCard
            client="CHATGPT"
            saved={data.company.chatgptPluginUrl}
            address={address}
          />
          <TeamPluginCard client="CLAUDE" saved={data.company.claudePluginUrl} address={address} />
        </>
      ) : error ? (
        <PluginsLoadFailed onRetry={() => void refetch()} />
      ) : (
        <Skeleton className="h-32" />
      )}
    </section>
  );
}
