import { Flask } from "@phosphor-icons/react";

import { t } from "@/i18n";

/** Across the top of every page of a sandbox: that it is one, its name and its release. */
export function SandboxBanner({ name, release }: { name: string; release: string }) {
  return (
    <div
      role="status"
      className="flex shrink-0 flex-wrap items-center justify-center gap-x-3 gap-y-1 bg-foreground px-4 py-1.5 text-[12.5px] text-background"
    >
      <Flask aria-hidden className="size-4 shrink-0" />
      <p className="font-semibold">{t("sandbox.banner.label")}</p>
      <p className="min-w-0 truncate">{name}</p>
      <p className="opacity-70">{t("sandbox.banner.release", { release })}</p>
    </div>
  );
}
