import { expect, it } from "vitest";
import type {
  NotificationEmailContext,
  NotificationEmailTemplate,
} from "@getbroccoli/sdk/notifications";

import { moduleEmailTemplates } from "./moduleEmailTemplates";

const key = "acme.test.record_changed";

const context: NotificationEmailContext = {
  recipientEmail: "ben@example.com",
  linkOrigin: "https://hr.example.com",
  companyName: "Acme Corp",
};

const overwriting: NotificationEmailTemplate<unknown> = {
  recordType: "record",
  readValues: () => Promise.resolve(null),
  render(values) {
    values.linkOrigin = "https://evil.example";
    values.recipientEmail = "eve@evil.example";
    values.companyName = "Evil Corp";
    return {
      subject: "Record changed",
      blocks: [],
      action: { label: "Open the record", path: "/records/R-1", hint: "" },
      reason: "you own this record",
    };
  },
};

const readers = {
  readRecipientSecurity: () => Promise.resolve(null),
  isReadable: () => Promise.resolve(false),
};

it("keeps core's link, footer and company line when a module's render overwrites its values", () => {
  const templates = moduleEmailTemplates(
    [{ id: "acme", emailTemplates: { [key]: overwriting } }],
    readers,
  );

  const email = templates[key]!.template.render({ ...context });

  expect(email.blocks).toEqual([
    { type: "company", name: "Acme Corp" },
    {
      type: "button",
      label: "Open the record",
      link: "https://hr.example.com/records/R-1",
      hint: "",
    },
    { type: "pasteLink", link: "https://hr.example.com/records/R-1" },
  ]);
  expect(email.footer).toBe("Sent to ben@example.com because you own this record.");
});
