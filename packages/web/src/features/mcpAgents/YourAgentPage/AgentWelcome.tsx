import { ChatCircle, X } from "@phosphor-icons/react";

import { t } from "@/i18n";

type Props = { client: string; onDismiss: () => void };

/** A first prompt to check that the agent can use a tool after consent. */
export function AgentWelcome({ client, onDismiss }: Props) {
  return (
    <div
      role="status"
      className="flex items-start gap-3 sm:items-center sm:gap-4 border-b bg-linear-to-br from-brand-soft to-background p-5 motion-safe:animate-in motion-safe:fade-in"
    >
      <span className="grid size-9 shrink-0 sm:size-12 place-items-center rounded-2xl bg-brand text-white">
        <ChatCircle size={24} weight="fill" aria-hidden />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="wrap-anywhere text-lg font-semibold">
          {t("mcpAgents.welcome.title", { client })}
        </span>
        <span className="text-sm text-brand-deep">
          {t(/chatgpt/i.test(client) ? "mcpAgents.welcome.chatgpt" : "mcpAgents.welcome.detail")}
        </span>
      </div>
      <button
        type="button"
        aria-label={t("mcpAgents.welcome.dismiss")}
        onClick={onDismiss}
        className="grid size-9 shrink-0 place-items-center rounded-lg text-brand-deep hover:bg-brand-soft"
      >
        <X size={14} weight="bold" aria-hidden />
      </button>
    </div>
  );
}
