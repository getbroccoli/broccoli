import { usePayloadMutation } from "@getbroccoli/web-sdk/data";
import { Button, FieldError, Input, Label } from "@getbroccoli/web-sdk/ui";
import { type FormEvent, useState } from "react";
import { toast } from "sonner";

import { type AgentPluginClient, SetAgentPluginUrlDocument } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { PluginDownload } from "./PluginDownload";

type Props = { client: AgentPluginClient; saved: string | null };

/** Each provider has its own link. Clearing it restores personal downloads. */
export function TeamPluginForm({ client, saved }: Props) {
  const [typed, setTyped] = useState<string | null>(null);
  const [save, { loading, error, payloadError, reset }] =
    usePayloadMutation(SetAgentPluginUrlDocument);
  const value = typed ?? saved ?? "";
  const url = value.trim() || null;
  const chatGPT = client === "CHATGPT";
  const id = `plugin-${client}`;
  const name = t(chatGPT ? "mcpAgents.tabs.chatgpt" : "mcpAgents.tabs.claude");
  const failure = payloadError
    ? t("mcpAgents.plugin.invalid", { client: name })
    : error
      ? t("mcpAgents.plugin.saveFailed")
      : undefined;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (url === saved || loading) return;
    try {
      await save({ variables: { client, url } });
      setTyped(null);
      toast(t(url ? "mcpAgents.plugin.saved" : "mcpAgents.plugin.removed", { client: name }));
    } catch {
      // The mutation hook provides the error shown with this link.
    }
  }

  return (
    <div className="flex flex-col items-start gap-3 border-t pt-4 text-sm">
      <PluginDownload client={client} />
      <p>{t(chatGPT ? "mcpAgents.chatgpt.share" : "mcpAgents.claude.share")}</p>
      <form
        className="flex w-full flex-col gap-2"
        onSubmit={(event) => void submit(event)}
        noValidate
      >
        <Label htmlFor={id}>{t("mcpAgents.plugin.label", { client: name })}</Label>
        <div className="flex flex-wrap gap-2">
          <Input
            id={id}
            type="url"
            autoComplete="off"
            className="h-9 min-w-0 flex-1 basis-44"
            value={value}
            readOnly={loading}
            aria-invalid={!!failure}
            aria-describedby={`${id}-error`}
            onChange={(event) => {
              setTyped(event.target.value);
              reset();
            }}
          />
          <Button className="h-9" type="submit" disabled={url === saved || loading}>
            {t(!url && saved ? "mcpAgents.plugin.remove" : "settings.workspace.company.save")}
          </Button>
        </div>
        <FieldError id={`${id}-error`} message={failure} />
      </form>
    </div>
  );
}
