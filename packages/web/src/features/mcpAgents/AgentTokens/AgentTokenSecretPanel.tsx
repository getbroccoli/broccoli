import {
  Button,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

import { CopyableText } from "../YourAgentPage/CopyableText";

type Props = {
  name: string;
  secret: string;
  onDone: () => void;
};

/** The new token's secret, shown once, with a copy button and an example MCP client config. */
export function AgentTokenSecretPanel({ name, secret, onDone }: Props) {
  const config = JSON.stringify(
    {
      mcpServers: {
        broccoli: {
          type: "http",
          url: `${window.location.origin}/api/mcp`,
          headers: { Authorization: `Bearer ${secret}` },
        },
      },
    },
    null,
    2,
  );

  return (
    <div className="flex min-h-0 flex-col gap-5">
      <DialogHeader>
        <DialogTitle>{t("mcpAgents.tokens.secretTitle", { name })}</DialogTitle>
        <DialogDescription>{t("mcpAgents.tokens.secretDescription")}</DialogDescription>
      </DialogHeader>
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto">
        <div className="flex flex-col gap-2">
          <span className="text-sm font-medium">{t("mcpAgents.tokens.secretLabel")}</span>
          <CopyableText text={secret} copyLabel={t("mcpAgents.tokens.copyToken")} wrap />
          <p className="text-sm font-semibold text-destructive">
            {t("mcpAgents.tokens.secretNever")}
          </p>
        </div>
        <div className="flex flex-col gap-2">
          <span className="text-sm font-medium">{t("mcpAgents.tokens.configLabel")}</span>
          <pre className="overflow-x-auto rounded-lg border bg-app-backdrop p-3 font-mono text-[12.5px] leading-relaxed">
            {config}
          </pre>
          <p className="text-sm text-muted-foreground">{t("mcpAgents.tokens.configHint")}</p>
        </div>
      </div>
      <DialogFooter>
        <Button type="button" onClick={onDone}>
          {t("mcpAgents.tokens.done")}
        </Button>
      </DialogFooter>
    </div>
  );
}
