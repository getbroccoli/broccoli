import { type FieldError, invalidInput } from "@getbroccoli/sdk";

/** A person's UK bank details as stored: the sort code as 6 digits, the account number as 8. */
export interface BankAccount {
  accountName: string;
  sortCode: string;
  accountNumber: string;
  rollNumber: string | null;
}

/** Bank details as a person types them: dashes and spaces in the numbers are ignored. */
export interface BankAccountInput {
  accountName: string;
  sortCode: string;
  accountNumber: string;
  rollNumber?: string | null;
}

/**
 * Bank details from what a person typed; refuses each bad field by name and code, with messages
 * that never quote the value.
 */
export function parseBankAccount(input: BankAccountInput): BankAccount {
  const accountName = input.accountName.trim();
  const sortCode = input.sortCode.replace(/[\s-]/g, "");
  const accountNumber = input.accountNumber.replace(/\s/g, "");
  const rollNumber = input.rollNumber?.trim() || null;
  const errors = [
    accountNameError(accountName),
    digitsError("account.sortCode", sortCode, 6, "Enter a 6-digit sort code."),
    digitsError("account.accountNumber", accountNumber, 8, "Enter an 8-digit account number."),
    rollNumber && rollNumber.length > MAX_ROLL_NUMBER
      ? tooLong("account.rollNumber", MAX_ROLL_NUMBER)
      : null,
  ].filter((error) => error !== null);
  if (errors.length > 0) throw invalidInput(errors);
  return { accountName, sortCode, accountNumber, rollNumber };
}

function accountNameError(accountName: string): FieldError | null {
  if (accountName === "") {
    return {
      field: "account.accountName",
      code: "required",
      message: "Enter the account holder's name.",
    };
  }
  return accountName.length > MAX_ACCOUNT_NAME
    ? tooLong("account.accountName", MAX_ACCOUNT_NAME)
    : null;
}

function digitsError(
  field: string,
  digits: string,
  length: number,
  message: string,
): FieldError | null {
  if (digits === "") return { field, code: "required", message };
  return new RegExp(`^[0-9]{${length}}$`).test(digits) ? null : { field, code: "invalid", message };
}

function tooLong(field: string, max: number): FieldError {
  return { field, code: "too_long", message: `Use at most ${max} characters.` };
}

/** UK payment schemes carry the payee's name in at most 140 characters. */
const MAX_ACCOUNT_NAME = 140;

/** Building society roll numbers run up to 18 characters. */
const MAX_ROLL_NUMBER = 18;
