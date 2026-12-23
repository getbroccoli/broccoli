import { ArrowLeft, FileText } from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import { type ReactNode, useEffect, useRef } from "react";
import { Button, buttonVariants, cn } from "@getbroccoli/web-sdk/ui";

import { StepBars, StepList, type StepView } from "@/features/setup";
import { t } from "@/i18n";

type Props = {
  steps: StepView[];
  title: string;
  description: string;
  /** How wide the step's content runs, such as "max-w-[720px]". */
  widthClass: string;
  submitLabel: string;
  submitDisabled: boolean;
  /** Why the last try failed, said above the buttons. */
  failure: string | null;
  /** Beside the button, such as how many categories are chosen. */
  note?: string;
  /** Goes to the step before; the first step offers Set up later on a phone instead. */
  onBack?: () => void;
  onSubmit: () => void;
  children: ReactNode;
};

/** The full page of the documents setup: its steps beside a card with one step's form. */
export function DocumentSetupFrame(props: Props) {
  const { steps, title, widthClass, failure, note, onBack } = props;
  const heading = useRef<HTMLHeadingElement>(null);
  const current = steps.findIndex(({ state }) => state === "current") + 1;

  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
  }, [title]);

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden bg-app-backdrop text-foreground md:flex-row">
      <title>{`${title} · ${t("app.name")}`}</title>
      <aside className="flex shrink-0 flex-col gap-6 px-3 pt-3 pb-2 md:w-[252px] md:py-4">
        <div className="hidden h-9 items-center gap-2.5 px-2 md:flex">
          <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-brand text-brand-foreground">
            <FileText size={15} aria-hidden />
          </span>
          <span className="text-[15px] font-semibold tracking-tight">
            {t("documents.setup.title")}
          </span>
        </div>
        <nav aria-label={t("documents.setup.progress")} className="relative px-2 md:px-0">
          <StepList steps={steps} />
          <StepBars steps={steps} />
          {steps.length > 1 && (
            <p className="absolute top-0 right-2 text-sm text-muted-foreground md:hidden">
              {t("documents.setup.stepOf", {
                step: String(current),
                count: String(steps.length),
              })}
            </p>
          )}
        </nav>
        <Link
          to="/"
          className={buttonVariants({
            variant: "ghost",
            size: "sm",
            className: "mt-auto hidden self-start md:inline-flex",
          })}
        >
          <ArrowLeft aria-hidden />
          {t("documents.setup.later")}
        </Link>
      </aside>
      <main className="m-2 mt-0 flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-sm md:my-3 md:mr-3 md:ml-0">
        <form
          noValidate
          className="flex min-h-0 flex-1 flex-col"
          onSubmit={(event) => {
            event.preventDefault();
            props.onSubmit();
          }}
        >
          <div className="min-h-0 flex-1 overflow-y-auto px-4 py-5 sm:px-10 sm:py-12">
            <div className={cn("mx-auto", widthClass)}>
              <h1
                ref={heading}
                tabIndex={-1}
                className="text-2xl leading-[1.15] font-semibold tracking-[-0.025em] outline-none sm:text-[34px] sm:leading-[1.08]"
              >
                {title}
              </h1>
              <p className="mt-2 text-[15px] leading-[1.5] text-muted-foreground sm:mt-3 sm:text-[17px]">
                {props.description}
              </p>
              <div className="mt-6 sm:mt-8">{props.children}</div>
            </div>
          </div>
          <footer className="shrink-0 border-t border-border px-4 py-3 sm:px-10">
            {failure && (
              <p role="alert" className="mb-3 text-sm text-destructive sm:text-right">
                {failure}
              </p>
            )}
            <div className="flex flex-col gap-2 sm:flex-row-reverse sm:items-center sm:gap-3.5">
              {note && (
                <p className="text-center text-sm text-muted-foreground sm:order-1">{note}</p>
              )}
              <Button type="submit" size="lg" disabled={props.submitDisabled}>
                {props.submitLabel}
              </Button>
              {onBack ? (
                <Button
                  type="button"
                  size="lg"
                  variant="ghost"
                  className="sm:order-2 sm:mr-auto sm:-ml-2.5"
                  onClick={onBack}
                >
                  {t("documents.setup.back")}
                </Button>
              ) : (
                <Link
                  to="/"
                  className={buttonVariants({
                    variant: "ghost",
                    size: "lg",
                    className: "md:hidden",
                  })}
                >
                  {t("documents.setup.later")}
                </Link>
              )}
            </div>
          </footer>
        </form>
      </main>
    </div>
  );
}
