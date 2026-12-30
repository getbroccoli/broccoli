import { ArrowSquareOut } from "@phosphor-icons/react";
import { type FormEvent, useState } from "react";
import { usePayloadMutation } from "@getbroccoli/web-sdk/data";
import {
  Button,
  buttonVariants,
  cn,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  FieldError,
  Input,
  Label,
} from "@getbroccoli/web-sdk/ui";

import {
  ConnectSlackWithBotTokenDocument,
  type ConnectSlackWithBotTokenMutation,
} from "@/__generated__/graphql";
import { t } from "@/i18n";
import { NumberedStep } from "@/lib/NumberedStep";
import { scrollIntoView } from "@/lib/scrollIntoView";

import { writeSlackConnection } from "./cache";

type Props = {
  /** The control to focus after closing, or true for the one that opened the dialog. */
  finalFocus: () => HTMLElement | true;
  onConnected: () => void;
  onClose: () => void;
};

/** How to make a Slack app of the company's own, and the field that connects its bot token. */
export function OwnSlackAppDialog({ finalFocus, onConnected, onClose }: Props) {
  const [botToken, setBotToken] = useState("");
  const [connect, { loading: connecting, error, payloadError }] = usePayloadMutation(
    ConnectSlackWithBotTokenDocument,
    { update: writeSlackConnection },
  );
  const tokenError =
    payloadError?.__typename === "InvalidInputError" ? t(refusalOf(payloadError)) : undefined;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    try {
      await connect({ variables: { botToken } });
      onConnected();
    } catch {
      // Shown through `error` or `payloadError`.
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !connecting && onClose()}>
      <DialogContent
        size="m"
        finalFocus={finalFocus}
        closeLabel={connecting ? undefined : t("imports.ownSlackApp.close")}
      >
        <form noValidate className="flex flex-col gap-4" onSubmit={(event) => void submit(event)}>
          <DialogHeader>
            <DialogTitle>{t("imports.ownSlackApp.open")}</DialogTitle>
            <DialogDescription>{t("imports.ownSlackApp.description")}</DialogDescription>
          </DialogHeader>
          <ol className="flex flex-col gap-6">
            <NumberedStep
              number={1}
              title={t("imports.ownSlackApp.create")}
              description={t("imports.ownSlackApp.createDetail")}
            >
              <a
                href={CREATE_APP_URL}
                target="_blank"
                rel="noreferrer"
                className={cn(
                  buttonVariants({ variant: "outline" }),
                  "h-9 self-start max-sm:h-11 max-sm:w-full",
                )}
              >
                {t("imports.ownSlackApp.createLink")}
                <ArrowSquareOut aria-hidden />
              </a>
            </NumberedStep>
            <NumberedStep
              number={2}
              title={t("imports.ownSlackApp.install")}
              description={t("imports.ownSlackApp.installDetail")}
            />
            <NumberedStep
              number={3}
              title={t("imports.ownSlackApp.paste")}
              description={t("imports.ownSlackApp.pasteDetail")}
            >
              <div ref={tokenError ? scrollIntoView : undefined} className="flex flex-col gap-2">
                <Label htmlFor="slack-bot-token">{t("imports.ownSlackApp.token")}</Label>
                <Input
                  id="slack-bot-token"
                  type="password"
                  autoComplete="off"
                  spellCheck={false}
                  placeholder={t("imports.ownSlackApp.tokenPlaceholder")}
                  className="h-10"
                  readOnly={connecting}
                  value={botToken}
                  onChange={(event) => setBotToken(event.target.value)}
                  // The dots would hide a new token joined to the refused one.
                  onPaste={(event) => event.currentTarget.select()}
                  aria-invalid={tokenError !== undefined}
                  aria-describedby={tokenError ? "slack-bot-token-error" : undefined}
                />
                <FieldError id="slack-bot-token-error" message={tokenError} />
              </div>
            </NumberedStep>
          </ol>
          {(error || payloadError) && !tokenError && (
            <p ref={scrollIntoView} role="alert" className="text-sm text-destructive">
              {t(
                payloadError?.__typename === "UnavailableError"
                  ? "imports.ownSlackApp.unreached"
                  : "imports.slack.failed",
              )}
            </p>
          )}
          <DialogFooter>
            <DialogClose render={<Button type="button" variant="ghost" disabled={connecting} />}>
              {t("imports.ownSlackApp.cancel")}
            </DialogClose>
            <Button
              type="submit"
              className="aria-disabled:opacity-50"
              disabled={!botToken.trim() || connecting}
              focusableWhenDisabled
            >
              {t(connecting ? "imports.ownSlackApp.connecting" : "imports.ownSlackApp.connect")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

type ConnectError = NonNullable<
  ConnectSlackWithBotTokenMutation["slack"]["connectWithBotToken"]["error"]
>;

function refusalOf({ fields }: Extract<ConnectError, { __typename: "InvalidInputError" }>) {
  return fields.some(({ code }) => code === "missing_scopes")
    ? "imports.ownSlackApp.missingScopes"
    : "imports.ownSlackApp.refused";
}

/** Slack's page for a new app, filled in with what the import needs: reading members and emails. */
const CREATE_APP_URL = `https://api.slack.com/apps?${new URLSearchParams({
  new_app: "1",
  manifest_json: JSON.stringify({
    display_information: { name: "Broccoli" },
    features: { bot_user: { display_name: "Broccoli" } },
    oauth_config: { scopes: { bot: ["users:read", "users:read.email"] } },
    settings: {
      org_deploy_enabled: false,
      socket_mode_enabled: false,
      // A rotating token expires within hours, and the import keeps the pasted one.
      token_rotation_enabled: false,
    },
  }),
})}`;
