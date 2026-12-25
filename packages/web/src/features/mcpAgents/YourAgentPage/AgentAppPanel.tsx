import { useQuery } from "@apollo/client/react";
import { useState } from "react";
import { Skeleton } from "@getbroccoli/web-sdk/ui";

import { type AgentPluginClient, AgentPluginsDocument } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { AGENT_APPS } from "./agentApps";
import { AgentAppSteps } from "./AgentAppSteps";
import { FootLink } from "./FootLink";
import { PluginsLoadFailed } from "./PluginsLoadFailed";
import { SharedPlugin } from "./SharedPlugin";
import { WaitingForAgent } from "./WaitingForAgent";

type Props = { client: AgentPluginClient; address: string };

/** Connecting Claude or ChatGPT: the company's shared plugin first, else the person's own steps. */
export function AgentAppPanel({ client, address }: Props) {
  const { data, error, refetch } = useQuery(AgentPluginsDocument);
  const [withoutPlugin, setWithoutPlugin] = useState(false);
  const [helping, setHelping] = useState(false);
  const { name } = AGENT_APPS[client];
  const company = data?.company;
  const saved = client === "CHATGPT" ? company?.chatgptPluginUrl : company?.claudePluginUrl;
  const shared = withoutPlugin ? null : saved;

  return (
    <>
      <div className="flex flex-col gap-6 p-6 max-sm:px-4 max-sm:py-5">
        {company ? (
          shared ? (
            <SharedPlugin client={name} company={company.name} url={shared} />
          ) : (
            <AgentAppSteps client={client} address={address} />
          )
        ) : error ? (
          <PluginsLoadFailed onRetry={() => void refetch()} />
        ) : (
          <Skeleton className="h-52" />
        )}
        {helping && !shared && (
          <p className="text-sm text-muted-foreground">{t("mcpAgents.connect.noCustomServer")}</p>
        )}
      </div>
      <WaitingForAgent client={name}>
        {saved && (
          <FootLink
            label={t(withoutPlugin ? "mcpAgents.shared.with" : "mcpAgents.shared.without")}
            onClick={() => setWithoutPlugin((without) => !without)}
          />
        )}
        {!shared && client === "CHATGPT" && (
          <FootLink
            label={t("mcpAgents.connect.cantSee")}
            expanded={helping}
            onClick={() => setHelping((shown) => !shown)}
          />
        )}
      </WaitingForAgent>
    </>
  );
}
