import { type FormEvent, useState } from "react";
import { usePayloadMutation } from "@getbroccoli/web-sdk/data";
import {
  Button,
  Checkbox,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
  Input,
  Label,
  OptionCard,
} from "@getbroccoli/web-sdk/ui";

import {
  AgentTokensDocument,
  type AgentTokenAccess,
  type AgentTokensQuery,
  CreateAgentTokenDocument,
} from "@/__generated__/graphql";
import { t, type MessageKey } from "@/i18n";

import { AgentTokenSecretPanel } from "./AgentTokenSecretPanel";
import { AGENT_TOKEN_ACCESS_LABELS, createAgentTokenError } from "./agentTokenText";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  options: AgentTokensQuery["agentTokenOptions"];
};

type CreatedToken = { name: string; secret: string };

const EXPIRY_CHOICES = [30, 90, 180, 365];
const ACCESS_CHOICES: AgentTokenAccess[] = ["READ_ONLY", "READ_AND_WRITE"];
const ACCESS_HINTS: Record<AgentTokenAccess, MessageKey> = {
  READ_ONLY: "mcpAgents.tokens.accessReadOnlyHint",
  READ_AND_WRITE: "mcpAgents.tokens.accessReadAndWriteHint",
};
const DEFAULT_ACCESS: AgentTokenAccess = "READ_ONLY";
const NAME_MAX_LENGTH = 60;

/** Asks for a token's name, areas, access and lifetime, then shows its secret once. */
export function CreateAgentTokenDialog({ open, onOpenChange, options }: Props) {
  const [created, setCreated] = useState<CreatedToken | null>(null);
  const [name, setName] = useState("");
  const [modules, setModules] = useState<ReadonlySet<string>>(new Set());
  const [access, setAccess] = useState<AgentTokenAccess>(DEFAULT_ACCESS);
  const [days, setDays] = useState(options.defaultDays);
  const expiryChoices = EXPIRY_CHOICES.filter((choice) => choice <= options.maxDays);
  const [createToken, creation] = usePayloadMutation(CreateAgentTokenDocument, {
    fetchPolicy: "no-cache",
    refetch: [AgentTokensDocument],
  });
  const canCreate = name.trim() !== "" && modules.size > 0 && !creation.loading;
  const errorMessage = creation.payloadError
    ? createAgentTokenError(creation.payloadError)
    : creation.error
      ? t("mcpAgents.tokens.createFailed")
      : null;

  const close = () => {
    if (creation.loading) return;
    onOpenChange(false);
  };

  const create = async (event: FormEvent) => {
    event.preventDefault();
    const token = await createToken({
      variables: {
        input: { name, modules: [...modules], access, expiresInDays: days },
      },
    }).catch(() => null);
    if (!token?.secret || !token.agentToken) return;
    setCreated({ name: token.agentToken.name, secret: token.secret });
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !next && close()}>
      <DialogContent
        className="flex max-h-[calc(100dvh-2rem)] flex-col sm:max-w-xl"
        closeLabel={t("mcpAgents.tokens.close")}
      >
        {created ? (
          <AgentTokenSecretPanel name={created.name} secret={created.secret} onDone={close} />
        ) : (
          <form onSubmit={(event) => void create(event)} className="flex min-h-0 flex-col gap-5">
            <div className="flex flex-col gap-0.5">
              <DialogTitle>{t("mcpAgents.tokens.createTitle")}</DialogTitle>
              <DialogDescription>{t("mcpAgents.tokens.createDescription")}</DialogDescription>
              <p className="pt-1.5 text-sm text-muted-foreground">
                {t("mcpAgents.tokens.actsAsYouHint")}
              </p>
            </div>
            <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="agent-token-name">{t("mcpAgents.tokens.name")}</Label>
                <Input
                  id="agent-token-name"
                  value={name}
                  maxLength={NAME_MAX_LENGTH}
                  placeholder={t("mcpAgents.tokens.namePlaceholder")}
                  onChange={(event) => setName(event.target.value)}
                />
                <p className="text-sm text-muted-foreground">{t("mcpAgents.tokens.nameHint")}</p>
              </div>
              <fieldset className="flex flex-col gap-2">
                <legend className="pb-1.5 text-sm font-medium">
                  {t("mcpAgents.tokens.modules")}
                </legend>
                <p className="text-sm text-muted-foreground">{t("mcpAgents.tokens.modulesHint")}</p>
                {options.areas.map((area) => (
                  <label key={area.id} className="flex items-center gap-3 text-sm">
                    <Checkbox
                      aria-label={area.name}
                      checked={modules.has(area.id)}
                      onCheckedChange={(checked) => setModules(toggled(modules, area.id, checked))}
                    />
                    {area.name}
                  </label>
                ))}
              </fieldset>
              <fieldset className="flex flex-col gap-2">
                <legend className="pb-1.5 text-sm font-medium">
                  {t("mcpAgents.tokens.access")}
                </legend>
                <div className="grid gap-2 sm:grid-cols-2">
                  {ACCESS_CHOICES.map((value) => (
                    <OptionCard
                      key={value}
                      name="agent-token-access"
                      value={value}
                      selected={access}
                      onSelect={setAccess}
                      title={t(AGENT_TOKEN_ACCESS_LABELS[value])}
                      hint={t(ACCESS_HINTS[value])}
                    />
                  ))}
                </div>
              </fieldset>
              <div className="flex flex-col gap-2">
                <Label htmlFor="agent-token-expiry">{t("mcpAgents.tokens.expiry")}</Label>
                <select
                  id="agent-token-expiry"
                  className="h-9 rounded-lg border border-input bg-background px-2 text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                  value={days}
                  onChange={(event) => setDays(Number(event.target.value))}
                >
                  {expiryChoices.map((choice) => (
                    <option key={choice} value={choice}>
                      {t("mcpAgents.tokens.expiryDays", { days: String(choice) })}
                    </option>
                  ))}
                </select>
              </div>
              {errorMessage && (
                <p role="alert" className="text-sm text-destructive">
                  {errorMessage}
                </p>
              )}
            </div>
            <DialogFooter>
              <DialogClose render={<Button type="button" variant="outline" />}>
                {t("mcpAgents.tokens.cancel")}
              </DialogClose>
              <Button type="submit" disabled={!canCreate}>
                {creation.loading ? t("mcpAgents.tokens.creating") : t("mcpAgents.tokens.create")}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

function toggled(ids: ReadonlySet<string>, id: string, on: boolean): ReadonlySet<string> {
  const next = new Set(ids);
  if (on) next.add(id);
  else next.delete(id);
  return next;
}
