import { usePayloadMutation } from "@getbroccoli/web-sdk/data";
import { Button, FieldError, Input, Label } from "@getbroccoli/web-sdk/ui";
import { type FormEvent, useState } from "react";
import { toast } from "sonner";

import { type AgentPluginClient, SetAgentPluginUrlDocument } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { AGENT_APPS } from "./agentApps";

type Props = {
  client: AgentPluginClient;
  saved: string | null;
  onSaved: () => void;
};

/** The link to the plugin an admin shared in one app. Clearing it stops offering the plugin. */
export function TeamPluginForm({ client, saved, onSaved }: Props) {
  const [typed, setTyped] = useState<string | null>(null);
  const [save, { loading, error, payloadError, reset }] =
    usePayloadMutation(SetAgentPluginUrlDocument);
  const value = typed ?? saved ?? "";
  const url = value.trim() || null;
  const id = `plugin-${client}`;
  const { name } = AGENT_APPS[client];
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
      onSaved();
      toast(t(url ? "mcpAgents.plugin.saved" : "mcpAgents.plugin.removed", { client: name }));
    } catch {
      // The mutation hook provides the error shown with this link.
    }
  }

  return (
    <form
      className="flex w-full flex-col gap-2"
      onSubmit={(event) => void submit(event)}
      noValidate
    >
      <Label htmlFor={id}>{t("mcpAgents.plugin.label", { client: name })}</Label>
      <div className="flex gap-2 max-sm:flex-col">
        <Input
          id={id}
          type="url"
          autoComplete="off"
          placeholder={t("mcpAgents.plugin.placeholder")}
          className="h-9 min-w-0 flex-1 max-sm:h-11 max-sm:flex-none"
          value={value}
          readOnly={loading}
          aria-invalid={!!failure}
          aria-describedby={`${id}-error`}
          onChange={(event) => {
            setTyped(event.target.value);
            reset();
          }}
        />
        <Button className="h-9 max-sm:h-11" type="submit" disabled={url === saved || loading}>
          {t(!url && saved ? "mcpAgents.plugin.remove" : "settings.workspace.company.save")}
        </Button>
      </div>
      <FieldError id={`${id}-error`} message={failure} />
    </form>
  );
}
