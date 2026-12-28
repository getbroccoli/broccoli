import { useRouteAction } from "@getbroccoli/web-sdk/router";
import { SetupStepForm } from "@getbroccoli/web-sdk/setup";
import { useNavigate, useRouteContext } from "@tanstack/react-router";
import { useState } from "react";
import { usePayloadMutation } from "@getbroccoli/web-sdk/data";
import { OptionCard, SecretField } from "@getbroccoli/web-sdk/ui";

import {
  ChooseExternalAgentDocument,
  SaveAiSourceDocument,
  type AiStepQuery,
} from "@/__generated__/graphql";
import { useSetupPages } from "@/features/setup";
import { t } from "@/i18n";

import { AiFooter } from "./AiFooter";
import { failureOf } from "./failureOf";
import { ReceiptReadingChoice } from "./ReceiptReadingChoice";
import { useReceiptReadingChoice } from "./useReceiptReadingChoice";

type Props = {
  ai: NonNullable<AiStepQuery["setup"]["ai"]>;
};

/**
 * Continue checks the chosen source and saves it with what AI may read. With Your agent, Gather is
 * where the agent connects. A managed instance has no source to choose.
 */
export function AiForm({ ai }: Props) {
  const navigate = useNavigate();
  const { holdsSetup, setupFlow } = useRouteContext({ from: "__root__" });
  // An agent brings in people's files, which a fresh company has none of.
  const offersAgent = holdsSetup && !setupFlow.fresh;
  const { next } = useSetupPages("ai");
  const [selectedSource, setSource] = useState(ai.source);
  const source =
    selectedSource === "EXTERNAL_AGENT" && !offersAgent
      ? ai.openRouterKey
        ? "OPENROUTER"
        : "BROCCOLI_AI"
      : selectedSource;
  // What the last Continue sent, as its failure says nothing about another source.
  const [triedSource, setTriedSource] = useState(source);
  // The key being typed; null while the known key is used, and Replace starts one.
  const [newKey, setNewKey] = useState<string | null>(null);
  const [saveAiSource, saving] = usePayloadMutation(SaveAiSourceDocument);
  const [chooseExternalAgent, choosing] = usePayloadMutation(ChooseExternalAgentDocument);
  const receiptReading = useReceiptReadingChoice(ai);
  const canReadReceipts = source === null ? ai.receiptReading.available : source === "BROCCOLI_AI";
  const [run, isContinuing] = useRouteAction();
  // Choosing the agent checks nothing, so it fails only in ways `failureOf` words as a retry.
  const failed =
    !isContinuing &&
    triedSource === source &&
    (source === "EXTERNAL_AGENT"
      ? choosing.error || choosing.payloadError
      : saving.error || saving.payloadError || receiptReading.failed);
  const busy = isContinuing;
  const knownKey = newKey === null ? ai.openRouterKey : null;
  const key = newKey ?? "";
  const asksForKey = source === "OPENROUTER" && knownKey === null;
  const failure = failed
    ? failureOf(source === "EXTERNAL_AGENT" ? null : (saving.payloadError ?? null), source)
    : null;
  // A refused key shows under the key field; a known key has no field, so it shows below.
  const keyFieldError = failure?.onKey && asksForKey ? t(failure.message) : undefined;

  // `usePayloadMutation` keeps a failure for display.
  const save = () => {
    setTriedSource(source);
    return run(
      async () => {
        if (source === "EXTERNAL_AGENT") {
          // Choosing it again would end the connected external agent's session.
          if (ai.source !== "EXTERNAL_AGENT") await chooseExternalAgent();
        } else if (source !== null) {
          await saveAiSource({
            variables: { input: { source, openRouterKey: asksForKey ? key : null } },
          });
        }
        if (canReadReceipts) await receiptReading.save();
      },
      () => navigate({ to: next }),
    );
  };

  return (
    <SetupStepForm
      onSubmit={save}
      footer={
        <AiFooter
          checking={isContinuing && source !== "EXTERNAL_AGENT" ? source : null}
          disabled={busy || (asksForKey && key.trim() === "")}
          busy={busy}
        />
      }
    >
      {source !== null && (
        <section className="flex flex-col gap-3.5">
          <h2 id="ai-source-title" className={SECTION_TITLE}>
            {t("setup.ai.source")}
          </h2>
          <fieldset
            className="flex flex-col gap-3"
            aria-labelledby="ai-source-title"
            disabled={busy}
          >
            <OptionCard
              name="ai-source"
              value="BROCCOLI_AI"
              selected={source}
              onSelect={setSource}
              title={t("setup.ai.broccoliAi")}
              hint={t("setup.ai.broccoliAiHint")}
            />
            {offersAgent && (
              <OptionCard
                name="ai-source"
                value="EXTERNAL_AGENT"
                selected={source}
                onSelect={setSource}
                title={t("setup.ai.agent")}
                hint={t("setup.ai.externalAgentHint")}
              />
            )}
            <OptionCard
              name="ai-source"
              value="OPENROUTER"
              selected={source}
              onSelect={setSource}
              title={t("setup.ai.openRouter")}
              hint={t(
                knownKey === "ENVIRONMENT"
                  ? "setup.ai.openRouterEnvironmentHint"
                  : "setup.ai.openRouterHint",
              )}
            >
              <div className="max-w-md">
                <SecretField
                  id="openrouter-key"
                  label={t("setup.ai.apiKey")}
                  value={knownKey ? null : key}
                  onChange={setNewKey}
                  masked
                  savedLabel={t(
                    knownKey === "ENVIRONMENT" ? "setup.ai.keyFound" : "setup.ai.keySaved",
                  )}
                  replaceLabel={t("setup.ai.replace")}
                  error={keyFieldError}
                  placeholder={t("setup.ai.apiKeyPlaceholder")}
                  hint={
                    <>
                      {t("setup.ai.noKey")}{" "}
                      <a
                        href={CREATE_KEY_URL}
                        target="_blank"
                        rel="noreferrer"
                        className="font-medium text-foreground underline underline-offset-2"
                      >
                        {t("setup.ai.createKey")}
                      </a>
                      .
                    </>
                  }
                />
              </div>
            </OptionCard>
          </fieldset>
        </section>
      )}
      <section className="flex flex-col gap-3.5">
        {source !== null && <h2 className={SECTION_TITLE}>{t("setup.ai.mayRead")}</h2>}
        <ReceiptReadingChoice
          checked={receiptReading.checked}
          onChange={receiptReading.choose}
          unavailable={
            canReadReceipts
              ? undefined
              : t(
                  source === null
                    ? "settings.ai.unavailable"
                    : "setup.ai.receiptReadingNeedsBroccoliAi",
                )
          }
          disabled={busy}
        />
      </section>
      {failure && keyFieldError === undefined && (
        <p role="alert" className="text-sm text-destructive">
          {t(failure.message)}
        </p>
      )}
    </SetupStepForm>
  );
}

const SECTION_TITLE = "text-[19px] font-semibold tracking-[-0.01em]";
const CREATE_KEY_URL = "https://openrouter.ai/keys";
