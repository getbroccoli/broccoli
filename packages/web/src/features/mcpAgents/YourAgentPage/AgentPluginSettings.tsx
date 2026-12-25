import { useQuery } from "@apollo/client/react";
import { Button, Skeleton } from "@getbroccoli/web-sdk/ui";

import { AgentPluginsDocument } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { SelfHostedNote } from "./SelfHostedNote";
import { TeamPluginForm } from "./TeamPluginForm";

/** Workspace admins can share the same package even while their own agent is connected. */
export function AgentPluginSettings() {
  const { data, error, refetch } = useQuery(AgentPluginsDocument);
  if (window.location.protocol !== "https:") return null;
  return (
    <section
      aria-labelledby="plugin-settings"
      className="flex flex-col gap-3 rounded-xl border p-4"
    >
      <h3 id="plugin-settings" className="text-sm font-semibold">
        {t("mcpAgents.plugin.title")}
      </h3>
      <p className="text-sm text-muted-foreground">{t("mcpAgents.plugin.existing")}</p>
      {data ? (
        <>
          {data.setup.mode === "SELF_HOSTED" && <SelfHostedNote />}
          <TeamPluginForm client="CLAUDE" saved={data.company.claudePluginUrl} />
          <TeamPluginForm client="CHATGPT" saved={data.company.chatgptPluginUrl} />
        </>
      ) : error ? (
        <div role="alert" className="flex flex-col items-start gap-2 text-sm text-destructive">
          {t("mcpAgents.plugin.loadFailed")}
          <Button variant="outline" onClick={() => void refetch()}>
            {t("settings.workspace.company.retry")}
          </Button>
        </div>
      ) : (
        <Skeleton className="h-32" />
      )}
    </section>
  );
}
