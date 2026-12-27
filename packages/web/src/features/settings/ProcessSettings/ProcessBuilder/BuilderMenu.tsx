import { DotsThree } from "@phosphor-icons/react";
import { usePayloadMutation } from "@getbroccoli/web-sdk/data";
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@getbroccoli/web-sdk/ui";
import { useState } from "react";
import { toast } from "sonner";

import {
  DiscardProcessDraftDocument,
  RequestsDocument,
  TurnProcessOffDocument,
  TurnProcessOnDocument,
} from "@/__generated__/graphql";
import { t } from "@/i18n";

import { forgetProcess } from "../../cache";
import type { BuilderProcess } from "../processDraft";
import { ConfirmDialog } from "./ConfirmDialog";

type Props = {
  process: BuilderProcess;
  /** Whether there is a draft to drop, saved or not. */
  hasDraft: boolean;
  disabled: boolean;
  onDiscarded: (process: BuilderProcess) => void;
  /** After a process never published went with its draft. */
  onGone: () => void;
};

/** Turning a process on or off, and dropping its draft. */
export function BuilderMenu({ process, hasDraft, disabled, onDiscarded, onGone }: Props) {
  const [asked, setAsked] = useState<"turnOff" | "discard" | null>(null);
  const [turnOn, turningOn] = usePayloadMutation(TurnProcessOnDocument, { refetch: REQUESTS });
  const [turnOff, turningOff] = usePayloadMutation(TurnProcessOffDocument, { refetch: REQUESTS });
  const [discard, discarding] = usePayloadMutation(DiscardProcessDraftDocument, {
    update: (cache, { data }) => {
      const payload = data?.processes.discardProcessDraft;
      if (payload && !payload.error && !payload.process) forgetProcess(cache, process.id);
    },
  });
  const variables = { input: { processKey: process.key } };
  const isPublished = process.publishedVersion !== null;
  const { name } = process;

  const turnOnAndSay = async () => {
    const payload = await turnOn({ variables }).catch(() => undefined);
    if (payload?.process) toast.success(t("processBuilder.turnedOn", { name }));
    else toast.error(t("processBuilder.switchFailed", { name }));
  };
  const confirmTurnOff = async () => {
    const payload = await turnOff({ variables }).catch(() => undefined);
    if (payload?.process) setAsked(null);
  };
  const confirmDiscard = async () => {
    // A published process with only unsaved changes has no draft on the server to drop.
    if (process.draftVersion === null) {
      setAsked(null);
      onDiscarded(process);
      return;
    }
    const payload = await discard({ variables }).catch(() => undefined);
    if (!payload) return;
    setAsked(null);
    if (payload.process) onDiscarded(payload.process);
    else onGone();
  };

  const isOff = isPublished && !process.isOn;
  return (
    <>
      {isOff && (
        <Button
          variant={hasDraft ? "outline" : "default"}
          disabled={disabled || turningOn.loading}
          onClick={() => void turnOnAndSay()}
        >
          {t("processBuilder.turnOn")}
        </Button>
      )}
      {(process.isOn || hasDraft) && (
        <DropdownMenu>
          <DropdownMenuTrigger
            disabled={disabled}
            render={
              <Button variant="outline" size="icon" aria-label={t("processBuilder.more")}>
                <DotsThree aria-hidden weight="bold" />
              </Button>
            }
          />
          <DropdownMenuContent align="end">
            {process.isOn && (
              <DropdownMenuItem onClick={() => setAsked("turnOff")}>
                {t("processBuilder.turnOff")}
              </DropdownMenuItem>
            )}
            {hasDraft && (
              <DropdownMenuItem variant="destructive" onClick={() => setAsked("discard")}>
                {t("processBuilder.discard")}
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      {asked === "turnOff" && (
        <ConfirmDialog
          title={t("processBuilder.turnOff.title", { name })}
          detail={t("processBuilder.turnOff.detail")}
          confirmLabel={t("processBuilder.turnOff")}
          busy={turningOff.loading}
          failure={turningOff.error ? t("processBuilder.switchFailed", { name }) : null}
          onConfirm={() => void confirmTurnOff()}
          onClose={() => setAsked(null)}
        />
      )}
      {asked === "discard" && (
        <ConfirmDialog
          title={t("processBuilder.discard.title", { name })}
          detail={t(
            isPublished ? "processBuilder.discard.detail" : "processBuilder.discard.detailNew",
          )}
          confirmLabel={t("processBuilder.discard")}
          busy={discarding.loading}
          failure={discarding.error ? t("processBuilder.saveFailed") : null}
          onConfirm={() => void confirmDiscard()}
          onClose={() => setAsked(null)}
        />
      )}
    </>
  );
}

/** The menu shows Requests once a form can be sent. */
const REQUESTS = [RequestsDocument];
