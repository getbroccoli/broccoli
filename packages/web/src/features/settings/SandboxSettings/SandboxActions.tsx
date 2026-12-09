import { useState } from "react";
import { Button } from "@getbroccoli/web-sdk/ui";

import type { SandboxSlot, StartingData } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { ConfirmSandboxDialog } from "./ConfirmSandboxDialog";
import { sandboxActions, type SandboxState } from "./sandboxText";
import type { useSandboxChanges } from "./useSandboxChanges";

type Props = {
  sandbox: { id: string; name: string; slot: SandboxSlot; startingData: StartingData };
  state: SandboxState;
  changes: ReturnType<typeof useSandboxChanges>;
  onDeleted: () => void;
};

/** The panel's Start, Reset, Stop and Delete, as the sandbox's slot and state allow. */
export function SandboxActions({ sandbox, state, changes, onDeleted }: Props) {
  const [confirming, setConfirming] = useState<"reset" | "delete" | null>(null);
  const allowed = sandboxActions(sandbox.slot, state);
  const { id, name } = sandbox;

  return (
    <div className="flex flex-wrap gap-2">
      {allowed.includes("start") && (
        <Button
          type="button"
          size="sm"
          disabled={changes.changing}
          onClick={() => void changes.start(id)}
        >
          {t("sandboxes.start")}
        </Button>
      )}
      {allowed.includes("reset") && (
        <Button type="button" variant="outline" size="sm" onClick={() => setConfirming("reset")}>
          {t("sandboxes.reset")}
        </Button>
      )}
      {allowed.includes("stop") && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={changes.changing}
          onClick={() => void changes.stop(id)}
        >
          {t("sandboxes.stop")}
        </Button>
      )}
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="text-destructive"
        onClick={() => setConfirming("delete")}
      >
        {t("sandboxes.delete")}
      </Button>
      <ConfirmSandboxDialog
        open={confirming === "reset"}
        onOpenChange={(open) => setConfirming(open ? "reset" : null)}
        title={t("sandboxes.resetDialog.title", { name })}
        description={t(
          sandbox.startingData === "LIVE_SETTINGS_WITH_DEMO_PEOPLE"
            ? "sandboxes.resetDialog.liveSettingsDescription"
            : "sandboxes.resetDialog.description",
        )}
        confirmLabel={t("sandboxes.reset")}
        pending={changes.changing}
        error={changes.error}
        onConfirm={() => changes.reset(id)}
      />
      <ConfirmSandboxDialog
        open={confirming === "delete"}
        onOpenChange={(open) => setConfirming(open ? "delete" : null)}
        title={t("sandboxes.deleteDialog.title", { name })}
        description={t("sandboxes.deleteDialog.description")}
        confirmLabel={t("sandboxes.delete")}
        destructive
        pending={changes.changing}
        error={changes.error}
        onConfirm={async () => {
          const deleted = await changes.remove(id);
          if (deleted) onDeleted();
          return deleted;
        }}
      />
    </div>
  );
}
