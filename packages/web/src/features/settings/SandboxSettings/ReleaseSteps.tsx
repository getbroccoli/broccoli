import { Check } from "@phosphor-icons/react";

import { t } from "@/i18n";

/** The three steps from a sandbox test to live; the first two are done once a build is approved. */
export function ReleaseSteps({ approver }: { approver?: string }) {
  const steps = [
    { label: t("sandboxes.steps.tested"), done: true },
    {
      label: approver
        ? t("sandboxes.steps.approved", { who: approver })
        : t("sandboxes.steps.approvedNoName"),
      done: true,
    },
    { label: t("sandboxes.steps.released"), done: false },
  ];
  return (
    <ol aria-label={t("sandboxes.steps.title")} className="flex flex-wrap items-center gap-2">
      {steps.map(({ label, done }, index) => (
        <li key={label} className="flex items-center gap-2 text-[12.5px]">
          {index > 0 && <span aria-hidden className="h-px w-4 bg-border" />}
          <span
            aria-hidden
            className={`flex size-4 items-center justify-center rounded-full text-[10px] ${
              done ? "bg-green-600 text-white" : "border border-border text-muted-foreground"
            }`}
          >
            {done ? <Check size={10} weight="bold" /> : index + 1}
          </span>
          <span className={done ? "" : "text-muted-foreground"}>
            {label}
            <span className="sr-only">{done ? t("sandboxes.steps.done") : ""}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}
