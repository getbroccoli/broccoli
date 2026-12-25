import { useQuery } from "@apollo/client/react";
import { ArrowSquareOut } from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import { useViewer } from "@getbroccoli/web-sdk/people";
import { buttonVariants, cn, Skeleton } from "@getbroccoli/web-sdk/ui";

import { type AgentPluginClient, AgentPluginsDocument } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { CopyableText } from "./CopyableText";
import { ManualSetup } from "./ManualSetup";
import { PluginDownload } from "./PluginDownload";
import { StepList } from "./StepList";

type Props = { client: AgentPluginClient; address: string };

/** Offer the shared plugin first so people don't upload a second copy. */
export function PluginSetup({ client, address }: Props) {
  const { data, error, refetch } = useQuery(AgentPluginsDocument);
  const admin = useViewer().operations.includes("MANAGE_WORKSPACE");
  const chatGPT = client === "CHATGPT";
  const shared = chatGPT ? data?.company.chatgptPluginUrl : data?.company.claudePluginUrl;
  const name = t(chatGPT ? "mcpAgents.tabs.chatgpt" : "mcpAgents.tabs.claude");

  return (
    <div className="flex flex-col gap-4 text-sm">
      {data ? (
        <>
          <p className="wrap-anywhere">
            {t(shared ? "mcpAgents.plugin.shared" : "mcpAgents.plugin.workspace", {
              host: window.location.host,
            })}
          </p>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            {!shared && <PluginDownload client={client} />}
            <a
              href={
                shared ??
                (chatGPT ? "https://chatgpt.com/plugins" : "https://claude.ai/customize/plugins")
              }
              target="_blank"
              rel="noopener noreferrer"
              className={
                shared
                  ? cn(buttonVariants(), "min-h-11 max-w-full whitespace-normal")
                  : "inline-flex min-h-11 items-center gap-1 font-medium underline underline-offset-2"
              }
            >
              {shared
                ? t("mcpAgents.plugin.openShared", { client: name })
                : t(chatGPT ? "mcpAgents.chatgpt.open" : "mcpAgents.claude.open")}
              <ArrowSquareOut aria-hidden />
            </a>
          </div>
          <StepList
            steps={[
              shared
                ? "mcpAgents.plugin.install"
                : chatGPT
                  ? "mcpAgents.chatgpt.upload"
                  : "mcpAgents.claude.upload",
              chatGPT ? "mcpAgents.chatgpt.signIn" : "mcpAgents.plugin.signIn",
              chatGPT ? "mcpAgents.chatgpt.step5" : "mcpAgents.claude.check",
            ]}
          />
          <p className="text-xs leading-relaxed text-muted-foreground">
            {t("mcpAgents.plugin.retry")}
          </p>
          {admin && (
            <Link
              to="/settings/workspace"
              className="w-fit font-medium underline underline-offset-2"
            >
              {t(shared ? "mcpAgents.plugin.manage" : "mcpAgents.plugin.team")}
            </Link>
          )}
        </>
      ) : error ? (
        <p role="alert">
          {t("mcpAgents.plugin.loadFailed")}{" "}
          <button type="button" className="underline" onClick={() => void refetch()}>
            {t("settings.workspace.company.retry")}
          </button>
        </p>
      ) : (
        <Skeleton className="h-28" />
      )}
      <details>
        <summary className="cursor-pointer font-medium">{t("mcpAgents.plugin.manual")}</summary>
        <div className="mt-3 flex flex-col gap-4">
          <CopyableText text={address} variant="outline" />
          <ManualSetup client={client} address={address} />
        </div>
      </details>
    </div>
  );
}
