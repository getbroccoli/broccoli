import { t } from "@/i18n";
import { useWebModules } from "@/lib/modules";

import { PromptIdea } from "./PromptIdea";

/** Prompts to paste into a connected agent, so the person sees it work: only what its tools answer. */
export function PromptIdeas() {
  const prompts = [
    ...useWebModules().flatMap(({ agent }) => agent?.prompts ?? []),
    t("mcpAgents.prompts.tasks"),
  ];
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-xs text-muted-foreground">{t("mcpAgents.prompts.title")}</span>
      <ul className="contents">
        {prompts.map((prompt) => (
          <PromptIdea key={prompt} text={prompt} />
        ))}
      </ul>
    </div>
  );
}
