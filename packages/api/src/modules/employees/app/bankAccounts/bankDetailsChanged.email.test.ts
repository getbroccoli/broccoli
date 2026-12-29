import { expect, test } from "vitest";

import {
  BANK_DETAILS_CHANGED_TEMPLATE,
  type BankDetailsChangedValues,
} from "./bankDetailsChanged.email";

const values: BankDetailsChangedValues = {
  recipient: "aisha@example.com",
  companyName: "Acme Corp",
  changer: { kind: "PERSON", name: "Avery Stone" },
  removed: false,
  changedAt: new Date("2026-12-18T09:00:00Z"),
  link: "https://acme.example/people/aisha",
};

test("points to the profile where the changed details are", () => {
  const email = BANK_DETAILS_CHANGED_TEMPLATE.render(values);

  expect(email.blocks).toContainEqual(
    expect.objectContaining({ type: "button", hint: "Your bank details are on your profile." }),
  );
});

test("says the profile holds no details after they were removed", () => {
  const email = BANK_DETAILS_CHANGED_TEMPLATE.render({ ...values, removed: true });

  expect(email.blocks).toContainEqual({
    type: "paragraph",
    text: "Avery Stone removed your bank details on Fri 18 Dec.",
  });
  expect(email.blocks).toContainEqual(
    expect.objectContaining({ type: "button", hint: "Add new bank details on your profile." }),
  );
});

test("names the London day of the change during British Summer Time", () => {
  const email = BANK_DETAILS_CHANGED_TEMPLATE.render({
    ...values,
    changedAt: new Date("2026-07-01T23:30:00Z"),
  });

  expect(email.blocks).toContainEqual({
    type: "paragraph",
    text: "Avery Stone changed your bank details on Thu 2 Jul.",
  });
});
