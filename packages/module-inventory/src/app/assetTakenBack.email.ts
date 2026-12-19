import type { Orm } from "@getbroccoli/sdk/db";
import type {
  NotificationEmailContent,
  NotificationEmailTemplate,
} from "@getbroccoli/sdk/notifications";

import { HOLDING_RECORD_TYPE } from "./names";
import { readHolding } from "./readHolding";

/** What the email to the last holder says. */
interface TakenBackValues {
  title: string;
  lost: boolean;
}

/** The email a person gets when an asset they held is taken back or marked lost. */
export function assetTakenBackEmail(orm: Orm): NotificationEmailTemplate<TakenBackValues> {
  return {
    recordType: HOLDING_RECORD_TYPE,
    readValues: async (_recipient, recordId) => {
      const holding = await readHolding(orm, recordId);
      if (!holding?.outcome) return null;
      return {
        values: { title: holding.title, lost: holding.outcome === "LOST" },
        senderName: null,
      };
    },
    render: renderTakenBack,
  };
}

function renderTakenBack({ title, lost }: TakenBackValues): NotificationEmailContent {
  return {
    subject: `${title} was taken back`,
    blocks: lost ? [{ type: "paragraph", text: "It was marked lost." }] : [],
    action: null,
    reason: "you held this asset",
  };
}
