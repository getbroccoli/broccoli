import { type FormEvent, useState } from "react";
import { usePayloadMutation } from "@getbroccoli/web-sdk/data";
import {
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
} from "@getbroccoli/web-sdk/ui";

import {
  AgentTokensDocument,
  type AgentTokenAccess,
  type AgentTokensQuery,
  CreateAgentTokenDocument,
} from "@/__generated__/graphql";
import { t } from "@/i18n";

import { AgentTokenAreas } from "./AgentTokenAreas";
import { AgentTokenSecretPanel } from "./AgentTokenSecretPanel";
import { createAgentTokenError } from "./agentTokenText";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  options: AgentTokensQuery["agentTokenOptions"];
};

type CreatedToken = { name: string; secret: string };

const EXPIRY_CHOICES = [30, 90, 180, 365];
const NAME_MAX_LENGTH = 60;

/** Asks for a token's name, areas with their access, and lifetime, then shows its secret once. */
export function CreateAgentTokenDialog({ open, onOpenChange, options }: Props) {
  const [created, setCreated] = useState<CreatedToken | null>(null);
  const [name, setName] = useState("");
  const [chosen, setChosen] = useState<ReadonlyMap<string, AgentTokenAccess>>(new Map());
  const [publish, setPublish] = useState(false);
  const [days, setDays] = useState(options.defaultDays);
  const expiryChoices = EXPIRY_CHOICES.filter((choice) => choice <= options.maxDays);
  const [createToken, creation] = usePayloadMutation(CreateAgentTokenDocument, {
    // The new token's secret never enters the cache.
    fetchPolicy: "no-cache",
    refetch: [AgentTokensDocument],
  });
  const canCreate = name.trim() !== "" && chosen.size > 0 && !creation.loading;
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
        input: {
          name,
          areas: [...chosen].map(([id, access]) => ({ id, access })),
          permissions: publish ? ["PUBLISH"] : [],
          expiresInDays: days,
        },
      },
    }).catch(() => null);
    if (!token?.secret || !token.agentToken) return;
    setCreated({ name: token.agentToken.name, secret: token.secret });
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !next && close()}>
      <DialogContent size="m" closeLabel={t("mcpAgents.tokens.close")}>
        {created ? (
          <AgentTokenSecretPanel name={created.name} secret={created.secret} onDone={close} />
        ) : (
          <form onSubmit={(event) => void create(event)} className="flex flex-col gap-5">
            <DialogHeader>
              <DialogTitle>{t("mcpAgents.tokens.createTitle")}</DialogTitle>
              <DialogDescription>{t("mcpAgents.tokens.createDescription")}</DialogDescription>
            </DialogHeader>
            <p className="text-sm text-muted-foreground">{t("mcpAgents.tokens.actsAsYouHint")}</p>
            <div className="flex flex-col gap-5">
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
              <AgentTokenAreas
                areas={options.areas}
                chosen={chosen}
                onChoose={setChosen}
                offersPublish={options.permissions.includes("PUBLISH")}
                publish={publish}
                onPublish={setPublish}
              />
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
              <DialogClose render={<Button type="button" variant="ghost" />}>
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
