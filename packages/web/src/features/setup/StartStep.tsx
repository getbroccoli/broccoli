import { useQuery } from "@apollo/client/react";
import { usePayloadMutation } from "@broccoli/web-sdk/data";
import { useRouteAction } from "@broccoli/web-sdk/router";
import { SetupStepForm } from "@broccoli/web-sdk/setup";
import { Button, buttonVariants, cn, OptionCard, Skeleton } from "@broccoli/web-sdk/ui";
import { ArrowLeft, ArrowRight } from "@phosphor-icons/react";
import { Link, useNavigate, useRouteContext } from "@tanstack/react-router";
import { useState } from "react";

import { ApproveImportDocument, StartStepDocument } from "@/__generated__/graphql";
import { useStartDemo } from "@/features/demo";
import { t, type MessageKey } from "@/i18n";

import { nextPage, previousPage, SetupLayout } from "./SetupLayout";

const CHOICES = ["FRESH", "IMPORT", "DEMO"] as const;

type StartChoice = (typeof CHOICES)[number];

const OPTIONS = {
  FRESH: {
    title: "setup.start.fresh",
    hint: "setup.start.freshHint",
    note: "setup.start.freshNote",
  },
  IMPORT: {
    title: "setup.start.import",
    hint: "setup.start.importHint",
    note: "setup.start.importNote",
  },
  DEMO: {
    title: "setup.start.demo",
    hint: "setup.start.demoHint",
    note: "setup.start.demoNote",
  },
} as const satisfies Record<StartChoice, Record<"title" | "hint" | "note", MessageKey>>;

/**
 * "How to start", after Setup Company: the owner starts with just themselves, brings their
 * people in, or explores the demo. The step list follows the card they picked.
 */
export function StartStep() {
  const navigate = useNavigate();
  const { setupFlow } = useRouteContext({ from: "__root__" });
  const { data, error, refetch } = useQuery(StartStepDocument, { fetchPolicy: "network-only" });
  const [chosen, setChosen] = useState<StartChoice | null>(null);
  const [approveImport, { error: approveError, payloadError: approveConflict }] =
    usePayloadMutation(ApproveImportDocument);
  const [run, approving] = useRouteAction();
  const demo = useStartDemo();
  const version = data?.import.version;
  const previous = previousPage("start", setupFlow);
  // Fresh company unless the owner already added a source, then Import your people.
  const defaultChoice: StartChoice = data && data.import.sources.length > 0 ? "IMPORT" : "FRESH";
  const choice = chosen ?? defaultChoice;
  const busy = approving || demo.starting;

  const startFresh = () =>
    run(
      async () => {
        if (!version) {
          return false;
        }
        try {
          await approveImport({ variables: { version } });
        } catch (failure) {
          void refetch();
          throw failure;
        }
      },
      () => navigate({ to: nextPage("start", { ...setupFlow, fresh: true }) }),
    );

  const startImport = () => void navigate({ to: nextPage("start", setupFlow) });

  const submit = () => {
    if (choice === "DEMO") {
      void demo.start();
    } else if (choice === "FRESH") {
      startFresh();
    } else {
      startImport();
    }
  };

  return (
    <SetupLayout
      step="start"
      flow={{ fresh: choice === "FRESH", demo: choice === "DEMO" }}
      title={t("setup.start.title")}
      description={t("setup.start.description")}
    >
      <SetupStepForm
        onSubmit={submit}
        footer={
          <div className="flex w-full items-center justify-between gap-3">
            {previous && (
              <Link
                to={previous}
                className={cn(buttonVariants({ variant: "ghost", size: "lg" }), "h-10 gap-2 px-3")}
                disabled={busy}
                aria-disabled={busy}
              >
                <ArrowLeft aria-hidden />
                {t("setup.back")}
              </Link>
            )}
            <Button
              type="submit"
              size="lg"
              className="ml-auto h-10 gap-2 px-4"
              disabled={busy || !data}
            >
              {t(choice === "DEMO" ? "setup.start.exploreDemo" : "setup.start.continue")}
              <ArrowRight weight="bold" aria-hidden />
            </Button>
          </div>
        }
      >
        {data ? (
          <>
            <fieldset className="flex flex-col gap-3" disabled={busy}>
              <legend className="sr-only">{t("setup.start.step")}</legend>
              {CHOICES.map((value) => (
                <OptionCard
                  key={value}
                  name="start-path"
                  value={value}
                  selected={choice}
                  onSelect={setChosen}
                  title={t(OPTIONS[value].title)}
                  hint={t(OPTIONS[value].hint)}
                />
              ))}
            </fieldset>
            <p className="text-sm leading-relaxed text-muted-foreground">
              {t(OPTIONS[choice].note)}
            </p>
          </>
        ) : error ? (
          <div role="alert" className="flex flex-col items-start gap-3">
            <p className="text-sm text-destructive">{t("imports.loadFailed")}</p>
            <Button type="button" variant="outline" onClick={() => void refetch()}>
              {t("imports.retry")}
            </Button>
          </div>
        ) : (
          <Skeleton className="h-[232px] rounded-xl" />
        )}
        {(approveError || approveConflict) && (
          <p role="alert" className="text-sm text-destructive">
            {t(approveConflict ? "setup.review.peopleChanged" : "setup.review.approveFailed")}
          </p>
        )}
        {demo.failed && (
          <p role="alert" className="text-sm text-destructive">
            {t("setup.start.failed")}
          </p>
        )}
      </SetupStepForm>
    </SetupLayout>
  );
}
