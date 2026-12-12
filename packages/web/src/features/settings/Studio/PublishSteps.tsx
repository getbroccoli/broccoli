import { CheckCircle, Circle, CircleNotch } from "@phosphor-icons/react";

import type { StudioQuery } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { publishSteps } from "./publishAttempt";

type Attempt = NonNullable<NonNullable<StudioQuery["sandboxes"]>["lastPublishAttempt"]>;

type Props = {
  attempt: Attempt | null;
  /** False while the page cannot read Broccoli mid-restart, which keeps the last step showing. */
  reachable: boolean;
};

/** The three steps of a publish, with the one it is on rehearsed while Broccoli cannot be read. */
export function PublishSteps({ attempt, reachable }: Props) {
  const [backup, update, restart] = publishSteps(attempt, reachable);
  const steps = [
    { state: backup, label: t("studio.steps.backup") },
    { state: update, label: t("studio.steps.update") },
    { state: restart, label: t("studio.steps.restart") },
  ];
  return (
    <ol className="flex flex-col gap-2">
      {steps.map(({ state, label }) => (
        <li key={label} className="flex items-center gap-2 text-sm">
          {state === "done" ? (
            <CheckCircle size={16} weight="fill" className="shrink-0 text-emerald-600" />
          ) : state === "active" ? (
            <CircleNotch size={16} className="shrink-0 animate-spin text-blue-600" />
          ) : (
            <Circle size={16} className="shrink-0 text-muted-foreground/40" />
          )}
          <span className={state === "pending" ? "text-muted-foreground" : undefined}>{label}</span>
        </li>
      ))}
    </ol>
  );
}
