import { Link } from "@tanstack/react-router";
import {
  Button,
  buttonVariants,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@getbroccoli/web-sdk/ui";

import type { ModuleStopReason } from "@/__generated__/graphql";
import { type MessageKey, t } from "@/i18n";

import type { OptionalModule } from "./cache";
import { useModuleSwitch } from "./useModuleSwitch";

/** The line each reason shows; START_FAILED leaves the title to say it, as its code explains it in the logs. */
const REASON_LINES: Record<ModuleStopReason, MessageKey | null> = {
  SDK_RANGE_UNMET: "settings.modules.reason.sdkRangeUnmet",
  MIGRATION_FAILED: "settings.modules.reason.migrationFailed",
  PACKAGE_REFUSED: "settings.modules.reason.packageRefused",
  DEPENDENCY_OFF: "settings.modules.reason.dependencyOff",
  START_FAILED: null,
};

type Props = {
  module: OptionalModule;
  /** The name of a module, including the one its reason names when that one is off. */
  nameOf: (moduleId: string) => string;
  /** Whether the person sees Studio, which only the owner does outside a sandbox. */
  seesStudio: boolean;
  onTryAgain: () => void;
  /** A needed module turned on, after which the dialog closes. */
  onTurnedOn: () => void;
  onClose: () => void;
};

/** Why a module stopped working, and the ways to start it again: retry it, or update it in Studio. */
export function ModuleWhyDialog({
  module,
  nameOf,
  seesStudio,
  onTryAgain,
  onTurnedOn,
  onClose,
}: Props) {
  const switched = useModuleSwitch("on");
  const neededId = module.off?.neededModuleId ?? null;
  const neededName = neededId ? nameOf(neededId) : null;
  const reasonLine = stopReasonLine(module.off?.reason ?? null, neededName);
  const error =
    switched.refusal?.message ?? (switched.failed ? t("settings.modules.switchFailed") : null);
  const turnOnNeeded = async () => {
    if (!neededId) return;
    const done = await switched.run(neededId);
    if (done) onTurnedOn();
  };
  return (
    <Dialog open onOpenChange={(open) => !open && !switched.pending && onClose()}>
      <DialogContent closeLabel={t("settings.modules.close")}>
        <DialogHeader>
          <DialogTitle>{t("settings.modules.why.title", { name: module.name })}</DialogTitle>
          {reasonLine && <DialogDescription>{reasonLine}</DialogDescription>}
        </DialogHeader>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <DialogFooter>
          {neededId ? (
            <Button type="button" disabled={switched.pending} onClick={() => void turnOnNeeded()}>
              {t("settings.modules.why.turnOnNeeded", { name: neededName ?? neededId })}
            </Button>
          ) : (
            <>
              <Button type="button" variant="outline" onClick={onTryAgain}>
                {t("settings.modules.why.tryAgain")}
              </Button>
              {seesStudio && (
                <Link to="/settings/studio" className={buttonVariants()}>
                  {t("settings.modules.why.updateInStudio")}
                </Link>
              )}
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** The one line under a stopped module's name, or null when its reason needs no words. */
function stopReasonLine(reason: ModuleStopReason | null, neededName: string | null): string | null {
  if (reason === null) return null;
  const key = REASON_LINES[reason];
  return key ? t(key, { name: neededName ?? "" }) : null;
}
