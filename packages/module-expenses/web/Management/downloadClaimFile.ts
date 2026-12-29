import { saveFile, saveResponseFile } from "@getbroccoli/web-sdk/data";

import { t } from "../i18n";
import type { ClaimQuery } from "./claimFilters";

/** Downloads one row per claim from the core export. */
export async function downloadClaims(body: unknown): Promise<void> {
  const response = await post("/api/record-exports", body);
  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new Error(payload?.error || t("management.export.failed"));
  }
  await saveResponseFile(response, "claims.csv");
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
  saveFile(file.name, new Blob([file.text], { type: "text/csv;charset=utf-8" }));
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
