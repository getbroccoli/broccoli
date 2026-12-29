import { useState } from "react";
import { useViewer } from "@getbroccoli/web-sdk/people";
import { Button } from "@getbroccoli/web-sdk/ui";

import { useDemoPresent } from "@/features/demo";
import { AgentPluginSettings } from "@/features/mcpAgents";
import { t } from "@/i18n";

import { CompanyDetailsSettings } from "./CompanyDetailsSettings";
import { CompanyCurrencySettings } from "./CompanyCurrencySettings";
import { ResetSetupDialog } from "./ResetSetupDialog";

/** The General tab of Settings › Workspace: company name, logo and currency, and the owner's danger zone. */
export function WorkspaceSettings() {
  const me = useViewer();
  const canReset = me.operations.includes("RESET_WORKSPACE");
  const demoPresent = useDemoPresent();
  const [resetting, setResetting] = useState(false);

  return (
    <section className="flex max-w-2xl flex-col gap-4">
      <div className="flex flex-col gap-1">
        <p className="text-sm text-muted-foreground">{t("settings.workspace.description")}</p>
      </div>
      <CompanyDetailsSettings />
      <CompanyCurrencySettings />
      <AgentPluginSettings />
      {canReset && (
        <section
          aria-labelledby="danger-zone-title"
          className="flex flex-col gap-3 rounded-xl border border-destructive/30 p-4"
        >
          <h3 id="danger-zone-title" className="text-sm font-semibold text-destructive">
            {t("settings.workspace.dangerZone")}
          </h3>
          {/* The demo's owner exits the demo from the workspace menu instead. */}
          {demoPresent === false && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex max-w-[48ch] flex-col gap-0.5">
                <p className="text-sm font-medium">{t("setup.reset.open")}</p>
                <p className="text-sm text-muted-foreground">{t("setup.reset.detail")}</p>
              </div>
              <Button variant="destructive" onClick={() => setResetting(true)}>
                {t("setup.reset.open")}
              </Button>
            </div>
          )}
          {demoPresent && <p className="text-sm">{t("settings.workspace.inDemo")}</p>}
        </section>
      )}
      {canReset && <ResetSetupDialog open={resetting} onOpenChange={setResetting} />}
    </section>
  );
}
