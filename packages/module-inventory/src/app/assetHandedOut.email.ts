import { formatShortDay, parseCalendarDate } from "@getbroccoli/sdk/dates";
import type { Orm } from "@getbroccoli/sdk/db";
import type {
  NotificationEmailContent,
  NotificationEmailTemplate,
} from "@getbroccoli/sdk/notifications";

import { assetRepository } from "../db";
import { HOLDING_RECORD_TYPE } from "./names";
import { readHolding } from "./readHolding";

/** What the email to a new holder says. */
interface HandedOutValues {
  title: string;
  returnBy: string | null;
  /** The holder's view. The management page when the asset's tag cannot be read. */
  path: string;
}

/** The email a person gets when an asset is handed to them: what, until when, and a link to it. */
export function assetHandedOutEmail(orm: Orm): NotificationEmailTemplate<HandedOutValues> {
  return {
    recordType: HOLDING_RECORD_TYPE,
    readValues: async (_recipient, recordId) => {
      const holding = await readHolding(orm, recordId);
      if (!holding) return null;
      const { assetId, title, returnBy } = holding;
      // The holding stores the composed title, not the tag the holder's page is addressed by.
      const asset = (await assetRepository(orm).findByIds([assetId]))[0];
      return {
        values: {
          title,
          returnBy,
          path: asset
            ? `/my-inventory/${encodeURIComponent(asset.tag)}`
            : `/inventory/assets/${assetId}`,
        },
        senderName: null,
      };
    },
    render: renderHandedOut,
  };
}

function renderHandedOut({ title, returnBy, path }: HandedOutValues): NotificationEmailContent {
  const returnDay = returnBy && parseCalendarDate(returnBy);
  return {
    subject: `${title} was handed to you`,
    blocks: returnDay
      ? [{ type: "paragraph", text: `Return it by ${formatShortDay(returnDay)}.` }]
      : [],
    action: {
      label: "Open asset",
      path,
      hint: "It opens in Broccoli once you sign in.",
    },
    reason: "you hold this asset",
  };
}
