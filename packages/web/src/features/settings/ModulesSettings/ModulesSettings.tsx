import { useQuery } from "@apollo/client/react";
import { useRouteContext } from "@tanstack/react-router";
import { useState } from "react";
import { Button, Skeleton } from "@getbroccoli/web-sdk/ui";

import { ModulesSettingsDocument } from "@/__generated__/graphql";
import { t } from "@/i18n";

import type { OptionalModule } from "./cache";
import { ModuleSwitchDialog } from "./ModuleSwitchDialog";
import { ModuleTable } from "./ModuleTable";
import { ModuleWhyDialog } from "./ModuleWhyDialog";

/** What the page asks before it changes a module: a switch, a retry, or the reason it stopped. */
type Ask =
  | { kind: "on" | "off" | "retry"; module: OptionalModule }
  | { kind: "why"; module: OptionalModule };

/** Settings › Manage modules: the optional modules this instance can run, and turning them off and on. */
export function ModulesSettings() {
  const { data, error, refetch } = useQuery(ModulesSettingsDocument);
  const { me, mode } = useRouteContext({ from: "__root__" });
  const [ask, setAsk] = useState<Ask | null>(null);
  const modules = data?.optionalModules;
  // A module's needs name other optional modules, which this list holds.
  const nameOf = (moduleId: string) =>
    modules?.find((one) => one.moduleId === moduleId)?.name ?? moduleId;

  return (
    <section className="flex flex-col gap-4">
      {modules ? (
        <>
          <ModuleTable
            modules={modules}
            nameOf={nameOf}
            onSwitch={(module, turn) => setAsk({ kind: turn, module })}
            onWhy={(module) => setAsk({ kind: "why", module })}
          />
          <p className="text-[13px] text-muted-foreground">{t("settings.modules.alwaysOn")}</p>
        </>
      ) : error ? (
        <div role="alert" className="flex flex-col items-start gap-3">
          <p className="text-sm text-destructive">{t("settings.modules.loadFailed")}</p>
          <Button type="button" variant="outline" onClick={() => void refetch()}>
            {t("settings.modules.loadRetry")}
          </Button>
        </div>
      ) : (
        <Skeleton className="h-[240px] rounded-xl" />
      )}
      {ask?.kind === "why" ? (
        <ModuleWhyDialog
          module={ask.module}
          nameOf={nameOf}
          seesStudio={Boolean(me?.isOwner) && mode !== "SANDBOX"}
          onTryAgain={() => setAsk({ kind: "retry", module: ask.module })}
          onTurnedOn={() => setAsk(null)}
          onClose={() => setAsk(null)}
        />
      ) : ask ? (
        <ModuleSwitchDialog
          module={ask.module}
          turn={ask.kind === "off" ? "off" : "on"}
          retry={ask.kind === "retry"}
          onClose={() => setAsk(null)}
        />
      ) : null}
    </section>
  );
}
