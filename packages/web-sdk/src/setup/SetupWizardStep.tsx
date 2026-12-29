import { type ReactNode, useEffect, useRef } from "react";

import { t } from "../copy";
import { Button, buttonVariants, cn } from "../ui";
import { SetupStepBars, type SetupStepView } from "./SetupStepBars";

interface SetupWizardStepProps {
  /** Every step with its state; empty on a page that belongs to none, such as the first choice. */
  steps: SetupStepView[];
  title: string;
  description: string;
  /** How wide the step's content runs, such as "max-w-[720px]". */
  widthClass: string;
  submitLabel: ReactNode;
  submitDisabled?: boolean;
  /** Why the last try failed, said above the buttons. */
  failure?: string | null;
  /** Beside the button, such as how many categories are chosen. */
  note?: string;
  /** Goes to the step before. */
  onBack?: () => void;
  /** The way out of setup, a link or button drawn with the classes given. */
  leave?: (className: string) => ReactNode;
  onSubmit: () => void;
  children: ReactNode;
}

/** One step of a module's own first setup, inside the app: its heading, content and buttons. */
export function SetupWizardStep(props: SetupWizardStepProps) {
  const { steps, title, failure, note, onBack } = props;
  const heading = useRef<HTMLHeadingElement>(null);
  const current = steps.findIndex(({ state }) => state === "current") + 1;

  useEffect(() => {
    heading.current?.closest("form")?.scrollIntoView({ block: "start" });
    heading.current?.focus({ preventScroll: true });
  }, [title]);

  return (
    <form
      noValidate
      className={cn("mx-auto scroll-mt-6 md:scroll-mt-8", props.widthClass)}
      onSubmit={(event) => {
        event.preventDefault();
        props.onSubmit();
      }}
    >
      <title>{`${title} · ${t("app.name")}`}</title>
      {steps.length > 0 && (
        <nav aria-label={t("setup.steps")} className="relative mb-5">
          <SetupStepBars steps={steps} />
          {steps.length > 1 && current > 0 && (
            <p className="absolute top-0 right-0 text-sm text-muted-foreground">
              {t("setup.stepOf", { step: String(current), count: String(steps.length) })}
            </p>
          )}
        </nav>
      )}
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
          // One pixel wider on each side, to cover the outline of a chosen card scrolled under it.
          "-mx-px mt-6 border-t border-border bg-card px-px py-3",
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
          <Button type="submit" size="lg" className={PHONE_HEIGHT} disabled={props.submitDisabled}>
            {props.submitLabel}
          </Button>
          {onBack && (
            <Button
              type="button"
              size="lg"
              variant="ghost"
              className={cn("order-2", PHONE_HEIGHT, FAR_LEFT)}
              onClick={onBack}
            >
              {t("setup.back")}
            </Button>
          )}
          {props.leave?.(
            buttonVariants({
              variant: "ghost",
              size: "lg",
              className: cn(PHONE_HEIGHT, onBack ? "sm:order-1" : FAR_LEFT),
            }),
          )}
        </div>
      </footer>
    </form>
  );
}

const FAR_LEFT = "mr-auto -ml-2.5";
const PHONE_HEIGHT = "max-md:h-11";
