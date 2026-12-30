import { z } from "zod";

import { EXPENSE_STATUSES } from "../app";
import { MILEAGE_VEHICLES, VAT_RATES } from "../domain";

/** The most expenses or claims one agent call returns. The next page starts at `after`. */
export const AGENT_PAGE = 50;

const DATE = z.string().describe("A calendar date, YYYY-MM-DD, not in the future.");
const MONEY = z.string().describe('A gross amount in the company currency, such as "12.50".');
const LINE = z.object({
  categoryId: z.string().describe("A category id from the company's expense categories."),
  description: z.string().nullable().describe("Null when the line has none."),
  amount: MONEY,
  vatRate: z.enum(VAT_RATES).describe("standard_20, reduced_5, zero_rated or no_vat."),
});

const EXPENSE_LINE = z.object({
  categoryId: z.string().nullable(),
  categoryName: z.string().nullable(),
  description: z.string().nullable(),
  amount: z.string(),
  vatRate: z.string(),
  vat: z.string(),
  miles: z.string().nullable(),
  ratePence: z.number().nullable(),
});

const EXPENSE_SUMMARY = z.object({
  expenseId: z.string(),
  status: z.string(),
  kind: z.string(),
  spendDate: z.string().nullable(),
  merchant: z.string().nullable(),
  description: z.string().nullable(),
  people: z.number(),
  total: z.string().nullable(),
  currency: z.string().nullable(),
  claimId: z.string().nullable(),
  rejectedFromClaimId: z.string().nullable(),
  decisionComment: z.string().nullable(),
  miles: z.string().nullable(),
  lineCount: z.number(),
  link: z.string(),
});

const EXPENSE_DETAIL = EXPENSE_SUMMARY.extend({
  unconverted: z
    .object({
      currency: z.string(),
      total: z.string(),
      lines: z.array(
        z.object({
          categoryId: z.string().nullable(),
          categoryName: z.string().nullable(),
          description: z.string().nullable(),
          original: z.string(),
          vatRate: z.string(),
        }),
      ),
    })
    .nullable()
    .describe(
      "The receipt's own currency and amounts while it waits for an exchange rate. It then has no total in the company currency.",
    ),
  lines: z.array(EXPENSE_LINE),
});

const CLAIM_SUMMARY = z.object({
  claimId: z.string(),
  status: z.string(),
  title: z.string().nullable(),
  total: z.string(),
  currency: z.string(),
  expenseCount: z.number(),
  submittedAt: z.string(),
  link: z.string(),
});

const PAGE = {
  first: z
    .number()
    .optional()
    .describe(
      "How many to return, at most 50. A larger whole number is capped. A fraction or a number below 1 is refused.",
    ),
  after: z
    .string()
    .nullable()
    .optional()
    .describe("The endCursor of the previous page. Null starts at the first page."),
};

/** Statuses are not_claimed, submitted, approved or rejected. A rejected expense can be claimed again. */
export const LIST_MY_EXPENSES = {
  title: "List my expenses",
  description:
    "The person's own expenses, newest spend first. Only not_claimed and rejected can be claimed, and only once complete: a claim needs a total and a date, among other details. submitted and approved are already in a claim.",
  inputSchema: {
    ...PAGE,
    statuses: z
      .array(z.enum(EXPENSE_STATUSES))
      .nullable()
      .optional()
      .describe("Only these statuses. Omit this to list every status."),
  },
  outputSchema: {
    expenses: z.array(EXPENSE_SUMMARY),
    hasMore: z.boolean(),
    endCursor: z.string().nullable(),
    reason: z.string().nullable(),
  },
  annotations: { readOnlyHint: true },
};

export const LIST_MY_CLAIMS = {
  title: "List my claims",
  description:
    "The person's own claims, newest first. A status is submitted, withdrawn, to_pay, closed or paid.",
  inputSchema: PAGE,
  outputSchema: {
    claims: z.array(CLAIM_SUMMARY),
    hasMore: z.boolean(),
    endCursor: z.string().nullable(),
    reason: z.string().nullable(),
  },
  annotations: { readOnlyHint: true },
};

export const LIST_CATEGORIES = {
  title: "List expense categories",
  description:
    "The company's expense categories, retired ones too. A new line uses an active category's id.",
  outputSchema: {
    categories: z.array(
      z.object({
        id: z.string(),
        name: z.string(),
        active: z.boolean().describe("False when the category is retired."),
      }),
    ),
  },
  annotations: { readOnlyHint: true },
};

export const READ_CLAIM = {
  title: "Read a claim",
  description:
    "One claim the person may read, with its expenses, their lines and receipt links. Refuses a claim they cannot read.",
  inputSchema: { claimId: z.string().describe("The claim's id.") },
  outputSchema: {
    ...CLAIM_SUMMARY.shape,
    submittedTotal: z.string(),
    paidOn: z.string().nullable(),
    paymentMethod: z.string().nullable(),
    paymentReference: z.string().nullable(),
    paidTo: z.string().nullable(),
    expenses: z.array(
      EXPENSE_DETAIL.extend({
        receipts: z.array(
          z.object({
            attachmentId: z.string(),
            name: z.string(),
            url: z
              .string()
              .describe("A link the person opens in Broccoli. An agent cannot download it."),
          }),
        ),
      }),
    ),
  },
  annotations: { readOnlyHint: true },
};

export const ADD_EXPENSE = {
  title: "Add an expense",
  description:
    "Records a receipt expense for the person, with its lines, in the company currency. It is not claimed yet. Same rules as the expense screen.",
  inputSchema: {
    spendDate: DATE,
    merchant: z.string().describe("Who was paid, such as Premier Inn."),
    description: z.string().nullable().describe("Null when the expense has none."),
    people: z
      .number()
      .optional()
      .describe(
        "How many people it covers, 1 to 1000. A category limit per person multiplies by it, so ask when a meal was shared. Left out, 1.",
      ),
    lines: z.array(LINE).describe("At least one line. The amounts are gross."),
  },
  outputSchema: EXPENSE_DETAIL.shape,
};

export const ADD_MILEAGE = {
  title: "Add a mileage expense",
  description:
    "Records a mileage journey for the person and prices its bands, including the part past 10,000 miles in the tax year. It is not claimed yet.",
  inputSchema: {
    spendDate: DATE,
    origin: z.string(),
    destination: z.string(),
    returnJourney: z.boolean().describe("True when the miles are both ways."),
    miles: z.string().describe('Miles, such as "151.0" or "10500".'),
    vehicle: z.enum(MILEAGE_VEHICLES).describe("car_or_van, motorcycle or bicycle."),
    passengers: z.number().describe("0 to 8, and only on a car or van."),
    purpose: z.string().nullable().describe("Null when the journey has none."),
  },
  outputSchema: ADD_EXPENSE.outputSchema,
};

export const ATTACH_FILE = {
  title: "Add a receipt to an expense",
  description:
    "A one-time link to upload one receipt to an expense the person may change, for ten minutes. Run the returned command in your shell from the folder that holds the file. Never put the file's bytes in a tool call.",
  inputSchema: {
    expenseId: z.string().describe("The expense's id."),
    fileName: z
      .string()
      .describe("The file's name, whose extension gives its type, such as receipt.png."),
  },
  outputSchema: { uploadUrl: z.string(), expiresAt: z.string(), command: z.string() },
};

export const CLAIM_EXPENSES = {
  title: "Claim expenses",
  description:
    "Submits the person's not-claimed or rejected expenses as one claim and asks their manager to approve it; if their manager changes while it waits, the new one is asked. An expense already in a claim is refused.",
  inputSchema: {
    expenseIds: z.array(z.string()).describe("The expenses to claim together."),
    title: z.string().nullable().describe("Null when the claim has no title."),
  },
  outputSchema: CLAIM_SUMMARY.shape,
};
