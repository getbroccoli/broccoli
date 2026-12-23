import { UserSwitch } from "@phosphor-icons/react";
import { useRouteContext } from "@tanstack/react-router";
import { toast } from "sonner";
import { Button } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

import { stopActing } from "./actingAsApi";
import { useActingAsChange } from "./useActingAsChange";
import { useReloadWhenActingChanges } from "./useReloadWhenActingChanges";
import "./ActingAsBanner.css";

/**
 * Across the top of every page while the session acts as another employee: whom, and the way
 * back; nothing otherwise. Outside the page's scroll and above panels, so it stays in sight.
 * Every page reloads when another tab starts or stops acting.
 */
export function ActingAsBanner() {
  const { me } = useRouteContext({ from: "__root__" });
  // A toast, since stopping opens Today first, which may draw another banner in another frame.
  const { change: stop, pending } = useActingAsChange(async () => {
    const stopped = await stopActing();
    if (!stopped) toast.error(t("actingAs.stopFailed"));
    return stopped;
  });
  useReloadWhenActingChanges();

  if (!me?.actingAs) return null;
  const name = `${me.actingAs.firstName} ${me.actingAs.lastName}`;

  return (
    <div
      role="status"
      data-slot="acting-as-banner"
      className="flex h-10 shrink-0 items-center justify-center gap-3 bg-primary px-4 text-[12.5px] text-primary-foreground"
    >
      <UserSwitch aria-hidden className="size-4 shrink-0" />
      <p className="min-w-0 truncate font-medium">{t("actingAs.banner", { name })}</p>
      <Button size="sm" variant="secondary" disabled={pending} onClick={() => stop()}>
        {t("actingAs.stop")}
      </Button>
    </div>
  );
}
