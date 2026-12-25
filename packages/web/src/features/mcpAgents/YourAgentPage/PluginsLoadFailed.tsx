import { Button } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

type Props = { onRetry: () => void };

/** The team's plugins couldn't be read, with a retry. */
export function PluginsLoadFailed({ onRetry }: Props) {
  return (
    <div role="alert" className="flex flex-col items-start gap-2 text-sm text-destructive">
      {t("mcpAgents.plugin.loadFailed")}
      <Button variant="outline" onClick={onRetry}>
        {t("settings.workspace.company.retry")}
      </Button>
    </div>
  );
}
