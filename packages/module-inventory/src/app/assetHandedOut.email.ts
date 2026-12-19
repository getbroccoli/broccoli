import { formatShortDay, parseCalendarDate } from "@getbroccoli/sdk/dates";
import type { Orm } from "@getbroccoli/sdk/db";
import type {
  NotificationEmailContent,
  NotificationEmailTemplate,
} from "@getbroccoli/sdk/notifications";

import { HOLDING_RECORD_TYPE } from "./names";
import { readHolding } from "./readHolding";

/** What the email to a new holder says. */
interface HandedOutValues {
  assetId: string;
  title: string;
  returnBy: string | null;
}

/** The email a person gets when an asset is handed to them: what, until when, and a link to it. */
export function assetHandedOutEmail(orm: Orm): NotificationEmailTemplate<HandedOutValues> {
  return {
    recordType: HOLDING_RECORD_TYPE,
    readValues: async (_recipient, recordId) => {
      const holding = await readHolding(orm, recordId);
      if (!holding) return null;
      const { assetId, title, returnBy } = holding;
      return { values: { assetId, title, returnBy }, senderName: null };
    },
    render: renderHandedOut,
  };
}

function renderHandedOut({ assetId, title, returnBy }: HandedOutValues): NotificationEmailContent {
  const returnDay = returnBy && parseCalendarDate(returnBy);
  return {
    subject: `${title} was handed to you`,
    blocks: returnDay
      ? [{ type: "paragraph", text: `Return it by ${formatShortDay(returnDay)}.` }]
      : [],
    action: {
      label: "Open asset",
      path: `/inventory/assets/${assetId}`,
      hint: "It opens in Broccoli once you sign in.",
    },
    reason: "you hold this asset",
  };
}
