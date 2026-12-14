import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

import type { OptionalModule } from "./cache";
import { useModuleSwitch } from "./useModuleSwitch";

type Props = {
  module: OptionalModule;
  turn: "on" | "off";
  /** Says "Try {name} again?" instead of switching: See why retries a module that stopped working. */
  retry?: boolean;
  onClose: () => void;
};

/**
 * Asks before a module turns off or on, which restarts Broccoli; a refusal of the change shows its
 * own words instead, since the server says which module must change first.
 */
export function ModuleSwitchDialog({ module, turn, retry = false, onClose }: Props) {
  const switched = useModuleSwitch(turn);
  if (switched.refusal?.__typename === "ConflictError") {
    const refusal = refusalLines(switched.refusal.message);
    return (
      <AlertDialog open onOpenChange={(open) => !open && onClose()}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{refusal.title}</AlertDialogTitle>
            {refusal.body && <AlertDialogDescription>{refusal.body}</AlertDialogDescription>}
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogAction onClick={onClose}>{t("settings.modules.ok")}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    );
  }
  const error =
    switched.refusal?.message ?? (switched.failed ? t("settings.modules.switchFailed") : null);
  const title = retry
    ? t("settings.modules.retry.title", { name: module.name })
    : t(turn === "off" ? "settings.modules.turnOff.title" : "settings.modules.turnOn.title", {
        name: module.name,
      });
  const confirmLabel = retry
    ? t("settings.modules.retry.confirm")
    : t(turn === "off" ? "settings.modules.turnOff.confirm" : "settings.modules.turnOn.confirm");
  return (
    <AlertDialog open onOpenChange={(open) => !open && !switched.pending && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>
            {t(turn === "off" ? "settings.modules.turnOff.body" : "settings.modules.turnOn.body")}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={switched.pending}>
            {t("settings.modules.cancel")}
          </AlertDialogCancel>
          <AlertDialogAction
            disabled={switched.pending}
            onClick={() => void switched.run(module.moduleId).then((done) => done && onClose())}
          >
            {confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/**
 * The server words a refusal in sentences; the dialog shows the first as its title and the rest
 * below, as the design board does.
 */
function refusalLines(message: string): { title: string; body: string } {
  const [title = "", ...rest] = message.split(". ");
  return { title: title.replace(/\.$/, ""), body: rest.join(". ") };
}
