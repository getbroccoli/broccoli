import { t } from "../i18n";
import type { ClaimQuery } from "./claimFilters";

/** Saves a CSV the browser was given. */
export function saveCsv(filename: string, text: BlobPart): void {
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.hidden = true;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

/** Downloads one row per claim from the core export. */
export async function downloadClaims(body: unknown): Promise<void> {
  const response = await post("/api/record-exports", body);
  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new Error(payload?.error || t("management.export.failed"));
  }
  saveCsv(
    filenameOf(response.headers.get("content-disposition")) ?? "claims.csv",
    await response.blob(),
  );
}

/** Downloads one row per line. The query stays a request, not a hook, because it runs on click. */
export async function downloadLines(variables: Omit<ClaimQuery, "first">): Promise<void> {
  const response = await post("/api/graphql", { query: LINES_QUERY, variables });
  const payload = (await response.json().catch(() => null)) as {
    data?: { expenseClaimLinesExport?: { name: string; text: string } };
    errors?: { message: string }[];
  } | null;
  const file = payload?.data?.expenseClaimLinesExport;
  if (!response.ok || !file) {
    throw new Error(payload?.errors?.[0]?.message || t("management.export.failed"));
  }
  saveCsv(file.name, file.text);
}

async function post(url: string, body: unknown): Promise<Response> {
  try {
    return await fetch(url, {
      method: "POST",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    // Without an answer there are only the browser's words, such as "Failed to fetch".
    throw new Error(t("expenses.noAnswer"));
  }
}

function filenameOf(header: string | null): string | null {
  const match = /(?:^|;)\s*filename="?([^";]+)"?/i.exec(header ?? "");
  return match?.[1]?.trim() || null;
}

const LINES_QUERY = `query ExpenseClaimLines(
  $statuses: [ExpenseClaimStatus!]
  $employeeIds: [ID!]
  $excludedEmployeeIds: [ID!]
  $submittedFrom: Date
  $submittedTo: Date
  $labelIds: [ID!]
  $excludedLabelIds: [ID!]
  $unlabelled: Boolean
  $labelled: Boolean
) {
  expenseClaimLinesExport(
    statuses: $statuses
    employeeIds: $employeeIds
    excludedEmployeeIds: $excludedEmployeeIds
    submittedFrom: $submittedFrom
    submittedTo: $submittedTo
    labelIds: $labelIds
    excludedLabelIds: $excludedLabelIds
    unlabelled: $unlabelled
    labelled: $labelled
  ) {
    name
    text
    rowCount
  }
}`;
