import { usePayloadMutation } from "@getbroccoli/web-sdk/data";

import {
  DeleteSandboxDocument,
  ResetSandboxDocument,
  RestartSandboxDocument,
  SandboxSettingsDocument,
  StopSandboxDocument,
} from "@/__generated__/graphql";
import { t } from "@/i18n";

const RELOAD_LIST = { refetch: [SandboxSettingsDocument] };

/** Start, stop, reset and delete of a sandbox; each resolves true once done, and shows only its own error. */
export function useSandboxChanges() {
  const [restartSandbox, restarting] = usePayloadMutation(RestartSandboxDocument, RELOAD_LIST);
  const [stopSandbox, stopping] = usePayloadMutation(StopSandboxDocument, RELOAD_LIST);
  const [resetSandbox, resetting] = usePayloadMutation(ResetSandboxDocument, RELOAD_LIST);
  const [deleteSandbox, deleting] = usePayloadMutation(DeleteSandboxDocument, RELOAD_LIST);
  const states = [restarting, stopping, resetting, deleting];
  const change = (run: () => Promise<unknown>) => {
    for (const state of states) state.reset();
    return run().then(Boolean, () => false);
  };

  const failed = states.find((state) => state.payloadError || state.error);
  return {
    start: (id: string) => change(() => restartSandbox({ variables: { input: { id } } })),
    stop: (id: string) => change(() => stopSandbox({ variables: { id } })),
    reset: (id: string) => change(() => resetSandbox({ variables: { id } })),
    remove: (id: string) => change(() => deleteSandbox({ variables: { id } })),
    changing: states.some((state) => state.loading),
    error: failed && (failed.payloadError?.message ?? t("sandboxes.actionFailed")),
  };
}
