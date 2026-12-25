import type { Orm } from "@getbroccoli/sdk/db";
import type {
  NotificationEmailContent,
  NotificationEmailTemplate,
} from "@getbroccoli/sdk/notifications";

import { conditionWord } from "./assetFields";
import { HOLDING_RECORD_TYPE } from "./names";
import { readHolding } from "./readHolding";

/** What the email to the last holder says. */
interface TakenBackValues {
  title: string;
  /** The condition it came back in, or null when it was marked lost. */
  conditionIn: string | null;
}

/** The email a person gets when an asset they held is taken back or marked lost. */
export function assetTakenBackEmail(orm: Orm): NotificationEmailTemplate<TakenBackValues> {
  return {
    recordType: HOLDING_RECORD_TYPE,
    readValues: async (_recipient, recordId) => {
      const holding = await readHolding(orm, recordId);
      if (!holding?.outcome) return null;
      return {
        values: { title: holding.title, conditionIn: holding.conditionIn },
        senderName: null,
      };
    },
    render: renderTakenBack,
  };
}

function renderTakenBack({ title, conditionIn }: TakenBackValues): NotificationEmailContent {
  const [subject, text] = conditionIn
    ? [`${title} was taken back`, `It came back ${conditionWord(conditionIn)}.`]
    : [`${title} was marked lost`, "It is no longer in your name. If you find it, hand it in."];
  return {
    subject,
    blocks: [{ type: "paragraph", text }],
    action: null,
    reason: "you held this asset",
  };
}
