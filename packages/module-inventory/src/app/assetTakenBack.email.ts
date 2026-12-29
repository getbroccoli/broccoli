import type { Orm } from "@getbroccoli/sdk/db";
import type {
  NotificationEmailContent,
  NotificationEmailTemplate,
} from "@getbroccoli/sdk/notifications";

import { conditionWord } from "./assetFields";
import { HOLDING_RECORD_TYPE } from "./names";
import { readHoldings } from "./readHolding";

/** What the email to the last holder says. */
interface TakenBackValues {
  /** The assets taken back together. */
  titles: string[];
  /** The condition they came back in, or null when marked lost. */
  conditionIn: string | null;
}

/** The email a person gets when assets they held are taken back or marked lost. */
export function assetTakenBackEmail(orm: Orm): NotificationEmailTemplate<TakenBackValues> {
  return {
    recordType: HOLDING_RECORD_TYPE,
    readValues: async (_recipient, recordId) => {
      const holdings = await readHoldings(orm, recordId, "closed");
      const [first] = holdings;
      if (!first?.outcome) return null;
      return {
        values: { titles: holdings.map(({ title }) => title), conditionIn: first.conditionIn },
        senderName: null,
      };
    },
    render: renderTakenBack,
  };
}

function renderTakenBack({ titles, conditionIn }: TakenBackValues): NotificationEmailContent {
  const one = titles.length === 1;
  const what = one ? `${titles[0]} was` : `${titles.length} assets were`;
  const [done, text] = conditionIn
    ? ["taken back", `${one ? "It" : "They"} came back ${conditionWord(conditionIn)}.`]
    : ["marked lost", "It is no longer in your name. If you find it, hand it in."];
  return {
    subject: `${what} ${done}`,
    blocks: [...(one ? [] : titles), text].map((line) => ({ type: "paragraph", text: line })),
    action: null,
    reason: one ? "you held this asset" : "you held these assets",
  };
}
