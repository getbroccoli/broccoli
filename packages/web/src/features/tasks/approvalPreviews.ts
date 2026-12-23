import type { ApprovalPreviewPart } from "@getbroccoli/web-sdk/tasks";

import { extensionPoint } from "@/lib/modules";

/** Modules' previews of the records an approval decides. */
export const approvalPreviews = extensionPoint<readonly ApprovalPreviewPart[]>("approval previews");
