import { Button } from "@getbroccoli/web-sdk/ui";

import { ConnectAgentBlock } from "@/features/mcpAgents";
import { t } from "@/i18n";

import { StudioAsks } from "./StudioAsks";

/** Studio before the owner's agent connects: what the agent builds, and how to connect it. */
export function StudioIntro({ selfHosted }: { selfHosted: boolean }) {
  return (
    <div className="grid max-w-[1100px] grid-cols-1 items-start gap-10 min-[1000px]:grid-cols-[minmax(0,1fr)_480px] min-[1000px]:gap-14">
      <div className="flex flex-col pt-2">
        <h2 className="text-[30px] leading-9 font-semibold tracking-tight">
          {t("studio.intro.title")}
        </h2>
        <p className="mt-2.5 mb-6 max-w-[480px] text-[15px] leading-[22px] text-muted-foreground">
          {t("studio.intro.description")}
        </p>
        <Label>{t("studio.intro.asks")}</Label>
        <StudioAsks copyable={false} />
        <div className="mt-6" />
        <Label>{t("studio.intro.youGet")}</Label>
        {/* An example of the card the agent's work arrives as; its buttons only show the shape. */}
        <div aria-hidden className="rounded-[14px] border bg-background px-[18px] py-4 shadow-xs">
          <div className="flex items-center gap-2.5">
            <span className="text-base font-semibold">
              {t("studio.card.version", { version: "0.1.0" })}
            </span>
            <ReadyPill />
          </div>
          <p className="mt-0.5 mb-3.5 text-sm text-muted-foreground">{t("studio.intro.example")}</p>
          <div className="flex gap-2">
            <Button tabIndex={-1}>{t("studio.card.preview")}</Button>
            <Button variant="outline" tabIndex={-1}>
              {t("studio.card.publish")}
            </Button>
          </div>
        </div>
        <p className="mt-3 text-[13px] text-muted-foreground">{t("studio.intro.safe")}</p>
      </div>
      <section aria-labelledby="studio-connect" className="rounded-2xl border p-6 shadow-xs">
        <h2 id="studio-connect" className="text-[17px] leading-6 font-semibold">
          {t("studio.intro.connect")}
        </h2>
        <p className="mt-1 mb-[18px] text-[13px] text-muted-foreground">
          {t("studio.intro.minutes")}
        </p>
        <ConnectAgentBlock selfHosted={selfHosted} />
      </section>
    </div>
  );
}

/** A small uppercase heading over a group. */
export function Label({ children }: { children: string }) {
  return (
    <p className="mb-2.5 text-[11px] font-semibold tracking-[.06em] text-muted-foreground uppercase">
      {children}
    </p>
  );
}

/** The ready card's pill; also on the examples of it. */
export function ReadyPill({ ghost = false }: { ghost?: boolean }) {
  return (
    <span
      className={
        ghost
          ? "rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground"
          : "rounded-full bg-blue-100 px-2.5 py-0.5 text-xs font-medium text-blue-800"
      }
    >
      {t("studio.card.ready.pill")}
    </span>
  );
}
