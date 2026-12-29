import { CheckCircle, WarningCircle } from "@phosphor-icons/react";

import { t } from "@/i18n";

import type { Place } from "../definition";
import type { Problems } from "./useProblemLines";

type Props = Problems & {
  onSelect: (place: Place) => void;
};

/** What to fix before publishing, each leading to where to fix it. */
export function ProblemList({ lines, failed, onSelect }: Props) {
  return (
    <section aria-live="polite" className="flex flex-col gap-2 rounded-xl border border-border p-4">
      <h2 className="text-sm font-semibold">{t("processBuilder.checks")}</h2>
      {failed && (
        <p role="alert" className="text-sm text-destructive">
          {t("processBuilder.checks.failed")}
        </p>
      )}
      {!failed && lines?.length === 0 && (
        <p className="flex items-center gap-2 text-sm">
          <CheckCircle aria-hidden weight="fill" className="shrink-0 text-emerald-600" />
          {t("processBuilder.checks.ready")}
        </p>
      )}
      {!failed && lines && lines.length > 0 && (
        <ul className="flex flex-col">
          {lines.map(({ text, place }) => (
            <li key={text}>
              <button
                type="button"
                onClick={() => onSelect(place)}
                className="flex w-full items-start gap-2 rounded-md px-1 py-1.5 text-left text-sm hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              >
                <WarningCircle
                  aria-hidden
                  weight="fill"
                  className="mt-0.5 shrink-0 text-amber-600"
                />
                {text}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
