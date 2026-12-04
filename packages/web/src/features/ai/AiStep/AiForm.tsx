import { useRouteAction } from "@broccoli/web-sdk/router";
import { ShieldCheck } from "@phosphor-icons/react";
import { SetupStepForm } from "@broccoli/web-sdk/setup";
import { useNavigate, useRouteContext } from "@tanstack/react-router";
import { useState } from "react";
import { usePayloadMutation } from "@broccoli/web-sdk/data";
import { OptionCard, SecretField } from "@broccoli/web-sdk/ui";

import {
  ChooseExternalAgentDocument,
  SaveAiSourceDocument,
  type AiSource,
  type AiStepQuery,
} from "@/__generated__/graphql";
import { useStartDemo } from "@/features/demo";
import { useSetupPages } from "@/features/setup";
import { t } from "@/i18n";

import { AiFooter } from "./AiFooter";
import { DemoDataCard } from "./DemoDataCard";
import { failureOf } from "./failureOf";

type Props = {
  ai: NonNullable<AiStepQuery["setup"]["ai"]>;
  /** Demo data is only for an import without people. */
  demoAvailable: boolean;
};

/**
 * Next checks the chosen source and saves it, then the owner gathers their files; with Your agent,
 * Gather is where the agent connects.
 */
export function AiForm({ ai, demoAvailable }: Props) {
  const navigate = useNavigate();
  const { holdsSetup } = useRouteContext({ from: "__root__" });
  const { next } = useSetupPages("ai");
  const [selectedSource, setSource] = useState<AiSource>(ai.source);
  const source =
    selectedSource === "EXTERNAL_AGENT" && !holdsSetup
      ? ai.openRouterKey
        ? "OPENROUTER"
        : "BROCCOLI_AI"
      : selectedSource;
  // The key being typed; null while the known key is used, and Replace starts one.
  const [newKey, setNewKey] = useState<string | null>(null);
  const [saveAiSource, saving] = usePayloadMutation(SaveAiSourceDocument);
  const [chooseExternalAgent, choosing] = usePayloadMutation(ChooseExternalAgentDocument);
  const [run, isContinuing] = useRouteAction();
  // Choosing the agent checks nothing, so it fails only in ways `failureOf` words as a retry.
  const failed =
    source === "EXTERNAL_AGENT"
      ? choosing.error || choosing.payloadError
      : saving.error || saving.payloadError;
  const demo = useStartDemo();
  const busy = isContinuing || demo.starting;
  const knownKey = newKey === null ? ai.openRouterKey : null;
  const key = newKey ?? "";
  const asksForKey = source === "OPENROUTER" && knownKey === null;
  const failure = failed
    ? failureOf(source === "EXTERNAL_AGENT" ? null : (saving.payloadError ?? null), source)
    : null;
  // A refused key shows under the key field; a known key has no field, so it shows below.
  const keyFieldError = failure?.onKey && asksForKey ? t(failure.message) : undefined;

  // `usePayloadMutation` keeps a failure for display.
  const save = () =>
    run(
      async () => {
        if (source !== "EXTERNAL_AGENT") {
          await saveAiSource({
            variables: { input: { source, openRouterKey: asksForKey ? key : null } },
          });
        } else if (ai.source !== "EXTERNAL_AGENT") {
          // Choosing it again would end the connected external agent's session.
          await chooseExternalAgent();
        }
      },
      () => navigate({ to: next }),
    );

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
      <p className="-mt-4 flex items-center gap-2 text-sm text-brand-deep">
        <ShieldCheck size={16} aria-hidden className="shrink-0" />
        {t("setup.ai.promise")}
      </p>
      <div className="flex flex-col gap-4">
        <fieldset className="flex flex-col gap-3" disabled={busy}>
          <legend className="sr-only">{t("setup.ai.options")}</legend>
          <OptionCard
            name="ai-source"
            value="BROCCOLI_AI"
            selected={source}
            onSelect={setSource}
            title={t("setup.ai.broccoliAi")}
            hint={t("setup.ai.broccoliAiHint")}
          />
          {holdsSetup && (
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
        {/* It describes Broccoli's own model, which the external agent replaces. */}
        {source !== "EXTERNAL_AGENT" && (
          <p className="text-sm leading-relaxed text-muted-foreground">{t("setup.ai.privacy")}</p>
        )}
      </div>
      <DemoDataCard
        disabled={busy}
        unavailable={!demoAvailable}
        starting={demo.starting}
        onUse={demo.start}
      />
      {failure && keyFieldError === undefined && (
        <p role="alert" className="text-sm text-destructive">
          {t(failure.message)}
        </p>
      )}
      {demo.failed && (
        <p role="alert" className="text-sm text-destructive">
          {t("setup.import.skipFailed")}
        </p>
      )}
    </SetupStepForm>
  );
}

const CREATE_KEY_URL = "https://openrouter.ai/keys";
