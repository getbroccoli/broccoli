import { t } from "../copy";
import { cn } from "../ui";

/** A step of a setup and how far it is; `pages` are its own pages, if it has several. */
export interface SetupStepView {
  id: string;
  title: string;
  state: "done" | "current" | "later";
  pages?: Omit<SetupStepView, "pages">[];
}

/** The current step's title over one bar per step; "Done" once every step is. */
export function SetupStepBars({ steps }: { steps: SetupStepView[] }) {
  const step = steps.find(({ state }) => state === "current");
  const current = step?.pages?.find(({ state }) => state === "current") ?? step;
  return (
    <div>
      <p aria-hidden className="text-sm font-semibold">
        {current?.title ?? t("setup.done")}
      </p>
      <ol className="mt-1 flex gap-1">
        {steps.map(({ id, title, state }) => (
          <li
            key={id}
            aria-current={state === "current" ? "step" : undefined}
            className="flex h-6 flex-1 items-center"
          >
            <span
              aria-hidden
              className={cn(
                "h-1 w-full rounded-full",
                state === "current" && "bg-foreground",
                state === "done" && "bg-brand",
                state === "later" && "bg-border",
              )}
            />
            <span className="sr-only">
              {title}
              {state === "done" && ` ${t("setup.completed")}`}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}
