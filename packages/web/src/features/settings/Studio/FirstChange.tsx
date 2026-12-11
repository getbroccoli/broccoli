import { t } from "@/i18n";

import { GroupLabel } from "./GroupLabel";
import { StudioAsks } from "./StudioAsks";

type Props = {
  /** The owner's name, whose agent is connected. */
  personName: string;
  /** Asks for the first change, or the next one once something is published. */
  title: string;
};

const NEXT_STEPS = ["build", "preview", "publish"] as const;

/** Studio with the agent connected and nothing to preview: changes to ask for, and what happens next. */
export function FirstChange({ personName, title }: Props) {
  return (
    <section className="grid grid-cols-1 items-start gap-8 rounded-2xl border border-emerald-100 bg-emerald-50/50 px-5 py-6 sm:px-8 sm:py-7 min-[1000px]:grid-cols-[minmax(0,1fr)_380px] min-[1000px]:gap-12">
      <div className="flex flex-col">
        <p className="inline-flex items-center gap-2 self-start rounded-full bg-emerald-100 py-0.5 pr-3 pl-2.5 text-[13px] font-medium text-emerald-900">
          <span aria-hidden className="size-2 rounded-full bg-emerald-600" />
          {t("studio.first.connected", { name: personName })}
        </p>
        <h2 className="mt-3.5 mb-1.5 text-[22px] leading-7 font-semibold">{title}</h2>
        <p className="mb-5 text-[15px] leading-[22px] text-muted-foreground">
          {t("studio.first.description")}
        </p>
        <StudioAsks copyable />
      </div>
      <div className="flex flex-col pt-1.5">
        <GroupLabel>{t("studio.next.heading")}</GroupLabel>
        <ol
          role="list"
          aria-label={t("studio.next.heading")}
          className="flex flex-col gap-4 text-sm"
        >
          {NEXT_STEPS.map((step, index) => (
            <li key={step} className="flex gap-3">
              <span
                aria-hidden
                className="flex size-6 shrink-0 items-center justify-center rounded-full border border-emerald-200 bg-background text-xs font-semibold text-emerald-800"
              >
                {index + 1}
              </span>
              <div>
                <p className="font-semibold">{t(`studio.next.${step}.title`)}</p>
                <p className="text-muted-foreground">{t(`studio.next.${step}.description`)}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
