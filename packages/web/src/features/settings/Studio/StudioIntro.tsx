import { cn } from "@getbroccoli/web-sdk/ui";

import { ConnectAgentBlock } from "@/features/mcpAgents";
import { t } from "@/i18n";

import { GroupLabel } from "./GroupLabel";
import { StudioAsks } from "./StudioAsks";

type Props = {
  selfHosted: boolean;
  /** Whether an agent built here before, so connecting comes first. */
  reconnect?: boolean;
};

/** Studio before the owner's agent connects: what the agent builds, and how to connect it. */
export function StudioIntro({ selfHosted, reconnect }: Props) {
  return (
    <div className="grid max-w-[1100px] grid-cols-1 items-start gap-10 min-[1000px]:grid-cols-[minmax(0,1fr)_480px] min-[1000px]:gap-14">
      <div className="flex flex-col pt-2">
        <h2 className="text-[30px] leading-9 font-semibold tracking-tight">
          {t("studio.intro.title")}
        </h2>
        <p className="mt-2.5 mb-6 max-w-[480px] text-[15px] leading-[22px] text-muted-foreground">
          {t("studio.intro.description")}
        </p>
        <GroupLabel>{t("studio.intro.asks")}</GroupLabel>
        <StudioAsks copyable={false} />
      </div>
      <section
        aria-labelledby="studio-connect"
        className={cn("rounded-2xl border p-6 shadow-xs", reconnect && "max-[999px]:order-first")}
      >
        <h2 id="studio-connect" className="text-[17px] leading-6 font-semibold">
          {t("studio.intro.connect")}
        </h2>
        <p className="mt-1 mb-[18px] text-[13px] text-muted-foreground">
          {t(reconnect ? "studio.intro.reconnect" : "studio.intro.minutes")}
        </p>
        <ConnectAgentBlock selfHosted={selfHosted} />
      </section>
    </div>
  );
}
