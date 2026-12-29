import { Link } from "@tanstack/react-router";
import { type ReactNode, useEffect, useRef } from "react";
import { Button, buttonVariants, cn } from "@getbroccoli/web-sdk/ui";

import { StepBars, type StepView } from "@/features/setup";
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
  /** Goes to the step before; the first step offers Set up later instead. */
  onBack?: () => void;
  onSubmit: () => void;
  children: ReactNode;
};

export function DocumentSetupFrame(props: Props) {
  const { steps, title, widthClass, failure, note, onBack } = props;
  const heading = useRef<HTMLHeadingElement>(null);
  const current = steps.findIndex(({ state }) => state === "current") + 1;

  useEffect(() => {
    heading.current?.closest("form")?.scrollIntoView({ block: "start" });
    heading.current?.focus({ preventScroll: true });
  }, [title]);

  return (
    <form
      noValidate
      className={cn("mx-auto scroll-mt-6 md:scroll-mt-8", widthClass)}
      onSubmit={(event) => {
        event.preventDefault();
        props.onSubmit();
      }}
    >
      <title>{`${title} · ${t("app.name")}`}</title>
      <nav aria-label={t("documents.setup.progress")} className="relative mb-5">
        <StepBars steps={steps} />
        {steps.length > 1 && (
          <p className="absolute top-0 right-0 text-sm text-muted-foreground">
            {t("documents.setup.stepOf", { step: String(current), count: String(steps.length) })}
          </p>
        )}
      </nav>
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
      <div className="mt-6 sm:mt-8 [&_:focus]:scroll-mb-28">{props.children}</div>
      <footer
        className={cn(
          "mt-6 border-t border-border bg-card py-3",
          !failure && "sticky bottom-0 z-10 [@media(max-height:500px)]:static",
        )}
      >
        {failure && (
          <p role="alert" className="mb-3 text-sm text-destructive sm:text-right">
            {failure}
          </p>
        )}
        <div className="flex flex-row-reverse flex-wrap items-center gap-2 sm:gap-3.5">
          {note && (
            <p className="w-full text-center text-sm text-muted-foreground sm:order-1 sm:w-auto">
              {note}
            </p>
          )}
          <Button type="submit" size="lg" disabled={props.submitDisabled}>
            {props.submitLabel}
          </Button>
          {onBack && (
            <Button
              type="button"
              size="lg"
              variant="ghost"
              className="order-2 mr-auto -ml-2.5"
              onClick={onBack}
            >
              {t("documents.setup.back")}
            </Button>
          )}
          <Link
            to="/"
            className={buttonVariants({
              variant: "ghost",
              size: "lg",
              className: onBack ? "hidden sm:inline-flex sm:order-1" : "mr-auto -ml-2.5",
            })}
          >
            {t("documents.setup.later")}
          </Link>
        </div>
      </footer>
    </form>
  );
}
