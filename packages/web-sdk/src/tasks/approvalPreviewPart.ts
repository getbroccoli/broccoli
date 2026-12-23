import type { ComponentType } from "react";

/** A module's preview of one record type's records, beside their details in an approval. */
export interface ApprovalPreviewPart {
  /** The full record type, such as `expenses.Expense`. */
  recordType: string;
  /** Reads its own data. Best loaded with `lazy`; when it fails, the app shows the first file. */
  component: ComponentType<ApprovalPreviewProps>;
}

export interface ApprovalPreviewProps {
  recordId: string;
}
