import type { Tx } from "@getbroccoli/sdk/db";
import type { Notifications } from "@getbroccoli/sdk/notifications";

/**
 * A notifications handle passed to modules before their templates exist. `bind` fills it once
 * those templates are registered; a call before that fails.
 */
export function boundNotifications(): {
  handle: Notifications;
  bind: (ready: Notifications) => void;
} {
  let ready: Notifications | undefined;
  return {
    handle: {
      trusted(tx: Tx) {
        if (!ready) throw new Error("Notifications are used only after the modules have started");
        return ready.trusted(tx);
      },
    },
    bind(next) {
      ready = next;
    },
  };
}
