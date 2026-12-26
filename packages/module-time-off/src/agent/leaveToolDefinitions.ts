import { z } from "zod";

/** The leave tools offered to a person's own agent: names, descriptions and the shapes of their answers. */

/** As long as the booking dialog's note. */
const MAX_NOTE_LENGTH = 1_000;

const DATE = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "A date as YYYY-MM-DD");

const LEAVE_INPUT = {
  timeOffTypeId: z.string().describe("From my_leave_balance."),
  startDate: DATE,
  endDate: DATE,
  halfDays: z
    .array(z.object({ date: DATE, dayPart: z.enum(["MORNING", "AFTERNOON"]) }))
    .optional()
    .describe("Days taken only in the morning or the afternoon; every other day is a full day."),
};

const WHEN_YOU_ASK = z.enum(["BOOKED_STRAIGHT_AWAY", "ASK_FOR_APPROVAL", "NOT_ALLOWED"]);

export const MY_LEAVE_BALANCE = {
  title: "My leave balance",
  description:
    "The person's own time off types this leave year: days used, waiting for approval and remaining, and whether asking for each is booked straight away, needs approval or isn't allowed here. A type with startsOn has not started: its days can be used only from then.",
  outputSchema: {
    today: z.string(),
    types: z.array(
      z.object({
        timeOffTypeId: z.string(),
        name: z.string(),
        whenYouAsk: WHEN_YOU_ASK,
        balance: z.enum(["FROM_ALLOWANCE", "UNLIMITED", "NO_BALANCE"]),
        periodStart: z.string(),
        periodEnd: z.string(),
        startsOn: z.string().nullable(),
        entitlement: z.number().nullable(),
        carriedOver: z.number().nullable(),
        bankHolidays: z.number().nullable(),
        used: z.number(),
        waiting: z.number(),
        remaining: z.number().nullable(),
      }),
    ),
    reason: z.string().nullable(),
  },
  annotations: { readOnlyHint: true },
};

export const PREVIEW_LEAVE = {
  title: "Preview leave",
  description:
    "What the person's own time off would cost, day by day (0 for days they don't work and bank holidays), and their balance before and after. Show it to the person before request_leave.",
  inputSchema: LEAVE_INPUT,
  outputSchema: {
    whenYouAsk: WHEN_YOU_ASK,
    days: z.array(
      z.object({
        date: z.string(),
        dayPart: z.enum(["FULL_DAY", "MORNING", "AFTERNOON"]),
        cost: z.number(),
      }),
    ),
    totalDays: z.number(),
    balances: z.array(
      z.object({
        periodStart: z.string(),
        periodEnd: z.string(),
        remainingBefore: z.number().nullable(),
        remainingAfter: z.number().nullable(),
      }),
    ),
    refusal: z.object({ reason: z.string(), date: z.string().nullable() }).nullable(),
  },
  annotations: { readOnlyHint: true },
};

export const REQUEST_LEAVE = {
  title: "Request leave",
  description:
    "Asks for the person's own time off, or books it when they may book it straight away. Only after the person confirmed the preview: pass its totalDays as expectedDays; a different cost is refused.",
  inputSchema: {
    ...LEAVE_INPUT,
    note: z
      .string()
      .max(MAX_NOTE_LENGTH)
      .optional()
      .describe("Saved with the time off; whoever may read the person's time off sees it."),
    expectedDays: z.number().describe("The preview's totalDays the person agreed to."),
  },
  outputSchema: {
    outcome: z.enum([
      "PENDING_APPROVAL",
      "BOOKED",
      "ENDED_WITH_NO_DECISION",
      "REJECTED_BY_APPROVER",
    ]),
    timeOffId: z.string(),
    totalDays: z.number(),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
};
