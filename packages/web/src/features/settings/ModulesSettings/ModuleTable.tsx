import { t } from "@/i18n";

import type { OptionalModule } from "./cache";
import { ModuleRow } from "./ModuleRow";

type Props = {
  modules: readonly OptionalModule[];
  /** The name of a module another needs, which the list holds. */
  nameOf: (moduleId: string) => string;
  onSwitch: (module: OptionalModule, turn: "on" | "off") => void;
  onWhy: (module: OptionalModule) => void;
};

/** Every optional module this instance can run, with whether it is off and what it needs. */
export function ModuleTable({ modules, nameOf, onSwitch, onWhy }: Props) {
  if (!modules.length) {
    return (
      <p className="rounded-xl border border-border px-4 py-3 text-sm text-muted-foreground">
        {t("settings.modules.empty")}
      </p>
    );
  }
  return (
    <div className="max-w-[52rem] overflow-hidden rounded-xl border border-border">
      <table className="w-full text-sm">
        <thead className="text-left text-[11px] tracking-wide text-muted-foreground uppercase max-md:hidden">
          <tr className="border-b border-border">
            <th scope="col" className="px-4 py-3 font-medium">
              {t("settings.modules.column.module")}
            </th>
            <th scope="col" className="w-[13.75rem] px-4 py-3 font-medium">
              {t("settings.modules.column.needs")}
            </th>
            <th scope="col" className="w-[7.5rem] px-4 py-3">
              <span className="sr-only">{t("settings.modules.column.actions")}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {modules.map((module) => (
            <ModuleRow
              key={module.moduleId}
              module={module}
              nameOf={nameOf}
              onSwitch={(turn) => onSwitch(module, turn)}
              onWhy={() => onWhy(module)}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}
