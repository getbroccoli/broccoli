import { t } from "@/i18n";

import { GroupLabel } from "./GroupLabel";
import { ReadyPill } from "./ReadyPill";
import { StudioAsks } from "./StudioAsks";

type Props = {
  /** The owner's name, whose agent is connected. */
  personName: string;
  /** Asks for the first change, or the next one once something is published. */
  title: string;
};

/** Studio with the agent connected and nothing to preview: changes to ask for, and where they arrive. */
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
      <div aria-hidden className="flex flex-col pt-1.5">
        <GroupLabel>{t("studio.first.showsUp")}</GroupLabel>
        <div className="rounded-[14px] border-[1.5px] border-dashed border-emerald-200 bg-background/55 px-[18px] py-4">
          <div className="flex items-center gap-2.5">
            <span className="text-base font-semibold text-muted-foreground/70">
              {t("studio.card.version", { version: "0.1.0" })}
            </span>
            <ReadyPill ghost />
          </div>
          <div className="mt-2 mb-4 h-2.5 w-3/5 rounded bg-muted" />
          <div className="flex gap-2">
            <span className="h-9 w-[68px] rounded-[10px] border" />
            <span className="h-9 w-[88px] rounded-[10px] bg-muted" />
          </div>
        </div>
        <p className="mt-3 text-[13px] leading-[18px] text-muted-foreground">
          {t("studio.first.safe")}
        </p>
      </div>
    </section>
  );
}
