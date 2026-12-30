import type { AgentPluginClient } from "@/__generated__/graphql";
import { t } from "@/i18n";
import { NumberedStep } from "@/lib/NumberedStep";

import { AGENT_APPS } from "./agentApps";
import { CopyAndOpen } from "./CopyAndOpen";

type Props = { client: AgentPluginClient; address: string };

/** How a person connects Claude or ChatGPT themselves: copy the address, add it there, sign in. */
export function AgentAppSteps({ client, address }: Props) {
  const chatGPT = client === "CHATGPT";
  const { name, connectUrl } = AGENT_APPS[client];
  return (
    <ol className="flex flex-col gap-6">
      <NumberedStep number={1} title={t("mcpAgents.connect.copyAddress")}>
        <CopyAndOpen text={address} client={client} url={connectUrl} />
      </NumberedStep>
      <NumberedStep
        number={2}
        title={t("mcpAgents.connect.add", { client: name })}
        description={t(chatGPT ? "mcpAgents.connect.addChatGPT" : "mcpAgents.connect.addClaude")}
      />
      <NumberedStep
        number={3}
        title={t(chatGPT ? "mcpAgents.connect.signInChatGPT" : "mcpAgents.connect.signInClaude")}
        description={t(
          chatGPT ? "mcpAgents.connect.allowChatGPT" : "mcpAgents.connect.allowClaude",
        )}
      />
    </ol>
  );
}
