import type { Orm } from "@getbroccoli/sdk/db";
import type {
  NotificationEmailContent,
  NotificationEmailTemplate,
} from "@getbroccoli/sdk/notifications";

import { shortDay } from "./holdingRules";
import { HOLDING_RECORD_TYPE } from "./names";
import { readHoldings } from "./readHolding";

/** What the email to a new holder says. */
interface HandedOutValues {
  /** The assets handed out together. */
  titles: string[];
  returnBy: string | null;
  /** The holder's view of the asset, addressed by its tag, or of all theirs. */
  path: string;
}

/** The email a person gets when assets are handed to them: what, until when, and a link. */
export function assetHandedOutEmail(orm: Orm): NotificationEmailTemplate<HandedOutValues> {
  return {
    recordType: HOLDING_RECORD_TYPE,
    readValues: async (_recipient, recordId) => {
      const holdings = await readHoldings(orm, recordId, "opened");
      const [first] = holdings;
      if (!first) return null;
      const path =
        holdings.length === 1 ? `/my-inventory/${encodeURIComponent(first.tag)}` : "/my-inventory";
      return {
        values: { titles: holdings.map(({ title }) => title), returnBy: first.returnBy, path },
        senderName: null,
      };
    },
    render: renderHandedOut,
  };
}

function renderHandedOut({ titles, returnBy, path }: HandedOutValues): NotificationEmailContent {
  const one = titles.length === 1;
  const lines = [
    ...(one ? [] : titles),
    ...(returnBy ? [`Return ${one ? "it" : "them"} by ${shortDay(returnBy)}.`] : []),
  ];
  return {
    subject: one ? `${titles[0]} was handed to you` : `${titles.length} assets were handed to you`,
    blocks: lines.map((text) => ({ type: "paragraph", text })),
    action: {
      label: one ? "Open asset" : "Open my assets",
      path,
      hint: "It opens in Broccoli once you sign in.",
    },
    reason: one ? "you hold this asset" : "you hold these assets",
  };
}
