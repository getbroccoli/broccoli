import { useState } from "react";
import { Button } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

import { ConfirmSandboxDialog } from "./ConfirmSandboxDialog";
import { sandboxActions, type SandboxState } from "./sandboxText";
import type { useSandboxChanges } from "./useSandboxChanges";

type Props = {
  sandbox: { id: string; name: string };
  state: SandboxState;
  changes: ReturnType<typeof useSandboxChanges>;
  onDeleted: () => void;
};

/** The panel's Start, Stop and Delete, as the sandbox's state allows. */
export function SandboxActions({ sandbox, state, changes, onDeleted }: Props) {
  const [confirming, setConfirming] = useState(false);
  const allowed = sandboxActions(state);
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
        onClick={() => setConfirming(true)}
      >
        {t("sandboxes.delete")}
      </Button>
      <ConfirmSandboxDialog
        open={confirming}
        onOpenChange={setConfirming}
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
