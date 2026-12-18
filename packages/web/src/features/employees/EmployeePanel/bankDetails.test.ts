import { expect, it } from "vitest";

import { bankAccountInput, bankDraftOf, formatSortCode, lastChangedText } from "./bankDetails";

it("shows a stored sort code in pairs", () => {
  expect(formatSortCode("201575")).toBe("20-15-75");
});

it("shows the London day a change was made on, which in summer can be a day after UTC", () => {
  expect(lastChangedText("2026-06-01T23:30:00.000Z")).toBe("Tue 2 Jun 2026");
});

it("sends the form's bank details as typed", () => {
  const input = bankAccountInput({
    accountName: "Aisha Begum",
    sortCode: "20-15-75",
    accountNumber: "31261234",
    rollNumber: "ROLL-1",
  });

  expect(input).toEqual({
    accountName: "Aisha Begum",
    sortCode: "20-15-75",
    accountNumber: "31261234",
    rollNumber: "ROLL-1",
  });
});

it("sends an empty roll number as none", () => {
  const input = bankAccountInput({
    accountName: "Aisha Begum",
    sortCode: "20-15-75",
    accountNumber: "31261234",
    rollNumber: "",
  });

  expect(input.rollNumber).toBeNull();
});

it("edits stored bank details with only the form's fields, so saving them again sends a valid input", () => {
  const stored = {
    __typename: "BankAccount",
    accountName: "Aisha Begum",
    sortCode: "201575",
    accountNumber: "31261234",
    rollNumber: null,
    changedAt: "2026-12-18T09:00:00.000Z",
  };

  expect(bankAccountInput(bankDraftOf(stored))).toEqual({
    accountName: "Aisha Begum",
    sortCode: "20-15-75",
    accountNumber: "31261234",
    rollNumber: null,
  });
});
