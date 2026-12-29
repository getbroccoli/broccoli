import { type CalendarDate, parseCalendarDate, todayInLondon } from "@getbroccoli/sdk/dates";
import type {
  RecordExportContent,
  RecordExportProblem,
  RecordExportRegistration,
} from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { claimRepository, settingsRepository, type StoredExportSettings } from "../../db";
import {
  bacsStandard18File,
  type BankFile,
  bankPayments,
  brightPayAdditions,
  type ExportClaim,
  METRO_FILE,
  natWestFile,
  pastDateProblems,
  processingDayProblems,
  santanderFile,
  type UkAccount,
  usableClaims,
} from "../../domain";
import type { ExpensesDependencies } from "../dependencies";
import { ownClaimRefusals } from "../ownClaimPayment";
import { CLAIM_EXPORT } from "./claimExport";
import { readPayrollNumbers } from "./personFields";
import { readExportClaims } from "./readExportClaims";

type Deps = Pick<
  ExpensesDependencies,
  "orm" | "transact" | "employees" | "records" | "bankAccounts"
>;

const NOT_MARKED_PAID = "Downloading doesn’t mark the claims paid.";

/** Claims to pay as files for payroll and for the company's bank, each person paid once. */
export function paymentExports(deps: Deps): Record<string, RecordExportRegistration> {
  const bank = bankExport(deps);
  const arrives =
    "Choose a weekday that isn’t a bank holiday. The money arrives the next working day.";
  return {
    "expenses.brightpay": {
      ...CLAIM_EXPORT,
      label: "BrightPay additions",
      summary: "one row per person",
      note: `${NOT_MARKED_PAID} In BrightPay, set Addition 2 as taxable: it is the part above HMRC’s rates.`,
      write: async (ctx, claimIds) => {
        const { claims, problems } = await claimsToPay(deps, ctx, claimIds);
        const people = [...new Set(claims.map(({ person }) => person.id))];
        return withProblems(
          brightPayAdditions(claims, await readPayrollNumbers(deps.records, ctx, people)),
          problems,
        );
      },
    },
    "expenses.natwest_rbs": bank("NatWest or RBS bank file", {
      date: "Payment date",
      fileFor: (date, today) => ({
        file: natWestFile(date),
        problems: pastDateProblems(date, today),
      }),
    }),
    "expenses.hsbc": bank("HSBC bank file", {
      date: "Processing day",
      note: arrives,
      fileFor: (date, today) => ({
        file: bacsStandard18File("HSBC", date, today),
        problems: processingDayProblems(date, today),
      }),
    }),
    "expenses.santander": bank("Santander bank file", {
      date: "Processing day",
      note: "The money arrives two working days later.",
      fileFor: (date, today) => ({
        file: santanderFile(date, today),
        problems: pastDateProblems(date, today),
      }),
    }),
    "expenses.metro": bank("Metro Bank file", { fileFor: () => ({ file: METRO_FILE }) }),
    "expenses.bacs_standard_18": bank("Bacs Standard 18 file", {
      date: "Processing day",
      note: arrives,
      fileFor: (date, today, { bacsServiceUserNumber }) => ({
        file: bacsStandard18File({ serviceUserNumber: bacsServiceUserNumber ?? "" }, date, today),
        problems: [
          ...processingDayProblems(date, today),
          ...(bacsServiceUserNumber
            ? []
            : [
                {
                  message:
                    "Add your Bacs Service User Number in Settings › Expenses › Exports. Without one, use your bank’s own format.",
                  blocks: true,
                },
              ]),
        ],
      }),
    }),
  };
}

/** How one bank's format differs from the others. */
interface BankFormat {
  /** What its date is called; absent when the file holds none. */
  date?: string;
  note?: string;
  fileFor: (
    date: CalendarDate,
    today: CalendarDate,
    settings: StoredExportSettings,
  ) => { file: BankFile; problems?: RecordExportProblem[] };
}

/** Makes the export of one bank's file from what is special about that bank. */
function bankExport(deps: Deps) {
  return (label: string, { date, note, fileFor }: BankFormat): RecordExportRegistration => ({
    ...CLAIM_EXPORT,
    label,
    summary: "one payment per person",
    note: [note, `${NOT_MARKED_PAID} Do that once your bank accepts the file.`]
      .filter(Boolean)
      .join(" "),
    ...(date && { inputs: [{ name: "paymentDate", label: date, kind: "date" }] }),
    write: async (ctx, claimIds, { paymentDate }) => {
      const { claims, problems } = await claimsToPay(deps, ctx, claimIds);
      const people = [...new Set(claims.map(({ person }) => person.id))];
      const [accounts, settings] = await Promise.all([
        deps.bankAccounts.read(ctx, people),
        settingsRepository(deps.orm).readExports(),
      ]);
      const today = todayInLondon();
      const { file, problems: refused = [] } = fileFor(
        // Core refuses a missing date, so only a file that holds none gets today.
        parseCalendarDate(paymentDate ?? "") ?? today,
        today,
        settings,
      );
      return withProblems(bankPayments(claims, accounts, payFromAccount(settings), file), [
        ...problems,
        ...refused,
      ]);
    },
  });
}

/** The claims a payment may hold: to pay, in pounds, and not the caller's own to approve. */
async function claimsToPay(
  deps: Deps,
  ctx: SecurityContext,
  claimIds: readonly string[],
): Promise<{ claims: ExportClaim[]; problems: RecordExportProblem[] }> {
  const { usable, problems } = usableClaims(await readExportClaims(deps, ctx, claimIds), {
    paid: false,
    currency: "GBP",
  });
  const stored = await claimRepository(deps.orm).findByIds(usable.map(({ id }) => id));
  const own = await deps.transact((tx) => ownClaimRefusals(deps, ctx, tx, stored));
  const refused = new Set(own.map(({ claimId }) => claimId));
  return {
    claims: usable.filter(({ id }) => !refused.has(id)),
    problems: [
      ...problems,
      ...own.map(({ claimId, message }) => ({ message, recordIds: [claimId], blocks: true })),
    ],
  };
}

function payFromAccount(settings: StoredExportSettings): UkAccount | null {
  const { payFromName, payFromSortCode, payFromAccountNumber } = settings;
  if (!payFromName || !payFromSortCode || !payFromAccountNumber) return null;
  return {
    accountName: payFromName,
    sortCode: payFromSortCode,
    accountNumber: payFromAccountNumber,
  };
}

function withProblems(
  content: RecordExportContent,
  problems: readonly RecordExportProblem[],
): RecordExportContent {
  return { ...content, problems: [...problems, ...(content.problems ?? [])] };
}
