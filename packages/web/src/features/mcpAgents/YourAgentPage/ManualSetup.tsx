import type { AgentPluginClient } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { OpenChatGPT } from "./OpenChatGPT";
import { StepList } from "./StepList";

type Props = { client: AgentPluginClient; address: string };

/** Connect directly when the client cannot install a private plugin. */
export function ManualSetup({ client, address }: Props) {
  const chatGPT = client === "CHATGPT";
  return (
    <>
      {chatGPT && <OpenChatGPT address={address} />}
      <StepList
        steps={
          chatGPT
            ? [
                "mcpAgents.chatgpt.step1",
                "mcpAgents.chatgpt.step2",
                "mcpAgents.chatgpt.step3",
                "mcpAgents.chatgpt.step4",
                "mcpAgents.chatgpt.step5",
              ]
            : [
                "mcpAgents.claude.step1",
                "mcpAgents.claude.step2",
                "mcpAgents.allowInBroccoli",
                "mcpAgents.claude.check",
              ]
        }
      />
      <p className="text-xs leading-relaxed text-muted-foreground">
        {t(chatGPT ? "mcpAgents.chatgpt.note" : "mcpAgents.claude.note")}
      </p>
    </>
  );
}
