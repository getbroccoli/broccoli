import type { Orm } from "@getbroccoli/sdk/db";
import type {
  NotificationEmailContent,
  NotificationEmailTemplate,
} from "@getbroccoli/sdk/notifications";

import { shortDay } from "./holdingRules";
import { HOLDING_RECORD_TYPE } from "./names";
import { readHolding } from "./readHolding";

/** What the email to a new holder says. */
interface HandedOutValues {
  title: string;
  returnBy: string | null;
  /** The holder's view, addressed by the asset's tag. */
  path: string;
}

/** The email a person gets when an asset is handed to them: what, until when, and a link to it. */
export function assetHandedOutEmail(orm: Orm): NotificationEmailTemplate<HandedOutValues> {
  return {
    recordType: HOLDING_RECORD_TYPE,
    readValues: async (_recipient, recordId) => {
      const holding = await readHolding(orm, recordId);
      if (!holding) return null;
      const { title, tag, returnBy } = holding;
      return {
        values: { title, returnBy, path: `/my-inventory/${encodeURIComponent(tag)}` },
        senderName: null,
      };
    },
    render: renderHandedOut,
  };
}

function renderHandedOut({ title, returnBy, path }: HandedOutValues): NotificationEmailContent {
  return {
    subject: `${title} was handed to you`,
    blocks: returnBy ? [{ type: "paragraph", text: `Return it by ${shortDay(returnBy)}.` }] : [],
    action: {
      label: "Open asset",
      path,
      hint: "It opens in Broccoli once you sign in.",
    },
    reason: "you hold this asset",
  };
}
