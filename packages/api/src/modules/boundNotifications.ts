import { ApplicationError } from "@getbroccoli/sdk";
import type { Tx } from "@getbroccoli/sdk/db";
import type { Notifications, PageNotice } from "@getbroccoli/sdk/notifications";

import { isNamespacedBy } from "../utils";

const NOT_THIS_MODULE = "This email isn't one this module sends.";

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
      forPageAction(ctx, tx) {
        if (!ready) throw new Error("Notifications are used only after the modules have started");
        return ready.forPageAction(ctx, tx);
      },
    },
    bind(next) {
      ready = next;
    },
  };
}

/**
 * The handle one module gets: `trusted` is unchanged, and page mail refuses a template key this
 * module does not own. A caller who is not signed in, and an empty or over-long key, fall through,
 * so those refusals stay sign-in and email-only.
 */
export function moduleScopedNotifications(
  moduleId: string,
  notifications: Notifications,
): Notifications {
  return {
    trusted(tx) {
      return notifications.trusted(tx);
    },
    forPageAction(ctx, tx) {
      return {
        notify(notice) {
          if (ctx.user && anotherModulesTemplate(moduleId, notice)) {
            throw new ApplicationError("INVALID_INPUT", NOT_THIS_MODULE);
          }
          return notifications.forPageAction(ctx, tx).notify(notice);
        },
      };
    },
  };
}

/** A non-empty template key of at most 200 characters that `moduleId` does not own. */
function anotherModulesTemplate(moduleId: string, notice: PageNotice): boolean {
  const key = ownedKey(notice);
  return key !== null && !isNamespacedBy(moduleId, key);
}

function ownedKey(notice: PageNotice): string | null {
  const key = (notice as { emailTemplateKey?: unknown } | null)?.emailTemplateKey;
  return typeof key === "string" && key.length > 0 && key.length <= 200 ? key : null;
}
