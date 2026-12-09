import type { Orm } from "@getbroccoli/sdk/db";
import type { Employees } from "@getbroccoli/sdk/employees";
import type { NotificationEmailTemplate } from "@getbroccoli/sdk/notifications";

import { PARKING_SPACE_TYPE, spacesByIds } from "./parkingRecordType";

/** What the email says about the space; readValues fills it for one recipient. */
interface SpaceProblemValues {
  holderName: string;
  label: string;
}

/** Emails the person who assigned a space when its holder reports a problem. */
export function spaceProblemEmail(
  orm: Orm,
  employees: Employees,
): NotificationEmailTemplate<SpaceProblemValues> {
  return {
    recordType: PARKING_SPACE_TYPE,
    readValues: async (recipient, recordId) => {
      const [space] = await spacesByIds(orm, [recordId]);
      if (!space?.holderId) return null;
      const holder = (await employees.read(recipient, [space.holderId])).get(space.holderId);
      if (!holder) return null;
      const holderName = `${holder.firstName} ${holder.lastName}`;
      return { values: { holderName, label: space.label }, senderName: holderName };
    },
    render: ({ holderName, label }) => ({
      subject: `${holderName} reported a problem with parking space ${label}`,
      blocks: [{ type: "paragraph", text: `${holderName} can't use parking space ${label}.` }],
      action: {
        label: "Open the space",
        path: `/spaces/${encodeURIComponent(label)}`,
        hint: "Give the space another holder.",
      },
      reason: "you assigned this space",
    }),
  };
}
