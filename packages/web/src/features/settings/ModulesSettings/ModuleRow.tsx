import { Button, StatusPill, Switch } from "@getbroccoli/web-sdk/ui";

import { type MessageKey, t } from "@/i18n";
import { isWebModuleLeftOut } from "@/lib/modules";

import type { OptionalModule } from "./cache";

/** What the module's origin reads: it ships in Broccoli's image, or an agent built it in Studio. */
const ORIGIN_LABELS: Record<OptionalModule["origin"], MessageKey> = {
  BUILT_IN_MODULE: "settings.modules.origin.builtIn",
  AGENT_BUILT_MODULE: "settings.modules.origin.agent",
};

type Props = {
  module: OptionalModule;
  /** The name of a module another needs, which the list holds. */
  nameOf: (moduleId: string) => string;
  onSwitch: (turn: "on" | "off") => void;
  onWhy: () => void;
};

/** One optional module: a switch, or why a module that stopped working is off; its needs beside it. */
export function ModuleRow({ module, nameOf, onSwitch, onWhy }: Props) {
  const stopped = module.off?.cause === "STOPPED_WORKING";
  const screensFailed = module.off === null && isWebModuleLeftOut(module.moduleId);
  const needs = module.needs.map(nameOf).join(", ");
  return (
    <tr className="border-b border-border last:border-0 max-md:flex max-md:items-center max-md:gap-3 max-md:px-4 max-md:py-3">
      <th
        scope="row"
        className="px-4 py-3 text-left font-normal max-md:min-w-0 max-md:flex-1 max-md:px-0 max-md:py-0"
      >
        <span className="flex flex-wrap items-center gap-2">
          <span className="font-semibold">{module.name}</span>
          <span className="max-md:hidden">
            <StatusPill tone="NEUTRAL">{t(ORIGIN_LABELS[module.origin])}</StatusPill>
          </span>
          {stopped && (
            <StatusPill tone="NEGATIVE">{t("settings.modules.stoppedWorking")}</StatusPill>
          )}
          {screensFailed && (
            <StatusPill tone="NEGATIVE">{t("settings.modules.screensFailed")}</StatusPill>
          )}
        </span>
        {screensFailed && (
          <span className="block text-[13px] text-muted-foreground">
            {t("settings.modules.screensFailedHelp")}
          </span>
        )}
        {needs && (
          <span className="block text-[13px] text-muted-foreground md:hidden">
            {t("settings.modules.needsLine", { needs })}
          </span>
        )}
      </th>
      <td className="px-4 py-3 text-muted-foreground max-md:hidden">
        {needs || t("settings.modules.none")}
      </td>
      <td className="px-4 py-3 text-right max-md:shrink-0 max-md:px-0 max-md:py-0">
        {stopped ? (
          <Button type="button" variant="outline" onClick={onWhy}>
            {t("settings.modules.seeWhy")}
          </Button>
        ) : (
          <Switch
            checked={module.off === null}
            aria-label={module.name}
            onCheckedChange={(on) => onSwitch(on ? "on" : "off")}
          />
        )}
      </td>
    </tr>
  );
}
