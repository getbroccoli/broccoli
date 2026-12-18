import { dateInLondon, formatShortDay } from "@getbroccoli/sdk/dates";

import type { EmailTemplate } from "../../../../integrations/mail";

/** What the bank details email says; it never holds the details themselves. */
export interface BankDetailsChangedValues {
  /** The person's address, named in the footer. */
  recipient: string;
  companyName: string;
  /** Who made the change: the person themselves, someone named, or an admin with no employee. */
  changer: { kind: "SELF" } | { kind: "PERSON"; name: string } | { kind: "ADMIN" };
  removed: boolean;
  changedAt: Date;
  /** The person's profile. */
  link: string;
}

export const BANK_DETAILS_CHANGED_TEMPLATE: EmailTemplate<BankDetailsChangedValues> = {
  name: "bankDetailsChanged",
  render: ({ recipient, companyName, changer, removed, changedAt, link }) => {
    const verb = removed ? "removed" : "changed";
    return {
      subject: "Your bank details changed",
      blocks: [
        { type: "company", name: companyName },
        { type: "heading", text: "Your bank details changed" },
        {
          type: "paragraph",
          text: `${changerText(changer)} ${verb} your bank details on ${formatShortDay(dateInLondon(changedAt))}.`,
        },
        { type: "paragraph", text: "If you didn't expect this, tell your HR team now." },
        {
          type: "button",
          label: "Open your profile",
          link,
          hint: removed
            ? "Add new bank details on your profile."
            : "Your bank details are on your profile.",
        },
        { type: "pasteLink", link },
      ],
      footer: `Sent to ${recipient}.`,
    };
  },
};

function changerText(changer: BankDetailsChangedValues["changer"]): string {
  switch (changer.kind) {
    case "SELF":
      return "You";
    case "PERSON":
      return changer.name;
    case "ADMIN":
      return "An admin";
  }
}
