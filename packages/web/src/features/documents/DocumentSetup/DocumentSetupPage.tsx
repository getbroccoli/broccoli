import { Folder, Lock } from "@phosphor-icons/react";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { useCache, usePayloadMutation } from "@getbroccoli/web-sdk/data";

import {
  type DocumentSetupStateFragment,
  SetUpDocumentsWithCategoriesDocument,
  SetUpDocumentsWithoutCategoriesDocument,
} from "@/__generated__/graphql";
import type { StepView } from "@/features/setup";
import { t } from "@/i18n";

import { rememberDocumentSetup } from "../cache";
import { setUpInputOf, suggestedChoices } from "./categoryChoices";
import { ChooseCategories } from "./ChooseCategories";
import { DocumentSetupFrame } from "./DocumentSetupFrame";
import { SetupCard } from "./SetupCard";

type Props = { suggestions: DocumentSetupStateFragment["suggestions"] };

/** HR's first visit to Documents: folders and labels only, or categories chosen in a second step. */
export function DocumentSetupPage({ suggestions }: Props) {
  const [withCategories, setWithCategories] = useState(false);
  const [step, setStep] = useState<"setup" | "categories">("setup");
  const [choices, setChoices] = useState(() => suggestedChoices(suggestions));
  const { save, clearFailure, saving, failure } = useSetUpDocuments();

  if (step === "categories") {
    const chosen = choices.filter((choice) => choice.chosen).length;
    return (
      <DocumentSetupFrame
        steps={stepsOf(withCategories, step)}
        title={t("documents.setup.categories.title")}
        description={t("documents.setup.categories.description")}
        widthClass="max-w-[1100px]"
        submitLabel={t("documents.setup.submit")}
        submitDisabled={chosen === 0 || saving}
        note={
          chosen === 1
            ? t("documents.setup.chosenOne")
            : t("documents.setup.chosen", { count: String(chosen) })
        }
        failure={failure}
        onBack={() => {
          clearFailure();
          setStep("setup");
        }}
        onSubmit={() => void save(choices)}
      >
        <ChooseCategories choices={choices} onChange={setChoices} />
      </DocumentSetupFrame>
    );
  }
  return (
    <DocumentSetupFrame
      steps={stepsOf(withCategories, step)}
      title={t("documents.setup.choose.title")}
      description={t("documents.setup.choose.description")}
      widthClass="max-w-[720px]"
      submitLabel={t(withCategories ? "documents.setup.continue" : "documents.setup.submit")}
      submitDisabled={saving}
      failure={failure}
      onSubmit={() => {
        if (!withCategories) {
          void save(null);
          return;
        }
        clearFailure();
        setStep("categories");
      }}
    >
      <fieldset className="grid gap-3 sm:grid-cols-2">
        <legend className="sr-only">{t("documents.setup.choose.title")}</legend>
        <SetupCard
          icon={Folder}
          title={t("documents.setup.simple.title")}
          hint={t("documents.setup.simple.hint")}
          gives={[
            t("documents.setup.simple.folders"),
            t("documents.setup.simple.labels"),
            t("documents.setup.simple.access"),
          ]}
          lacks={t("documents.setup.simple.lacks")}
          selected={!withCategories}
          onSelect={() => setWithCategories(false)}
        />
        <SetupCard
          icon={Lock}
          title={t("documents.setup.withCategories.title")}
          hint={t("documents.setup.withCategories.hint")}
          gives={[
            t("documents.setup.withCategories.choose"),
            t("documents.setup.withCategories.access"),
            t("documents.setup.withCategories.change"),
            t("documents.setup.withCategories.folders"),
          ]}
          lacks={t("documents.setup.withCategories.lacks")}
          selected={withCategories}
          onSelect={() => setWithCategories(true)}
        />
      </fieldset>
    </DocumentSetupFrame>
  );
}

/** Sets documents up, with the ticked categories or, for null, with none, then opens them. */
function useSetUpDocuments() {
  const cache = useCache();
  const navigate = useNavigate();
  const [setUpWithout, simple] = usePayloadMutation(SetUpDocumentsWithoutCategoriesDocument);
  const [setUpWith, categorised] = usePayloadMutation(SetUpDocumentsWithCategoriesDocument);

  // Each step saves its own way, so a failure of one must not show on the other.
  const clearFailure = () => {
    simple.reset();
    categorised.reset();
  };
  const save = async (choices: Parameters<typeof setUpInputOf>[0] | null) => {
    clearFailure();
    const saved = await (
      choices ? setUpWith({ variables: { input: setUpInputOf(choices) } }) : setUpWithout()
    ).catch(() => null);
    const documentSetup = saved?.documentSetup;
    if (!documentSetup) return;
    rememberDocumentSetup(cache, documentSetup);
    toast.success(t("documents.setup.done"));
    await navigate({ to: "/documents", search: { tab: "company" }, replace: true });
  };

  const refusal = categorised.payloadError ?? simple.payloadError;
  const failed = categorised.error ?? simple.error;
  return {
    save,
    clearFailure,
    saving: simple.loading || categorised.loading,
    failure: refusal?.message ?? (failed ? t("settings.documents.saveFailed") : null),
  };
}

/** The steps the choice leads to: Simple is done after the first. */
function stepsOf(withCategories: boolean, step: "setup" | "categories"): StepView[] {
  const onFirst = step === "setup";
  return [
    {
      id: "setup",
      title: t("documents.setup.step.setup"),
      state: onFirst ? "current" : "done",
      pages: [],
    },
    ...(withCategories
      ? [
          {
            id: "categories",
            title: t("documents.setup.step.categories"),
            state: onFirst ? ("later" as const) : ("current" as const),
            pages: [],
          },
        ]
      : []),
  ];
}
