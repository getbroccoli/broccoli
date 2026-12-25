import { useViewer } from "@getbroccoli/web-sdk/people";

import type { DocumentSubject } from "./cache";
import { visibilityText, type VisibilityText } from "./visibility";

/** Who can see a file about this employee, which says "you" when the viewer is that employee. */
export function useVisibilityText(employee: DocumentSubject | undefined): VisibilityText {
  const viewer = useViewer();
  const own = employee != null && employee.id === viewer.employee?.id;
  return (visibility) => visibilityText(visibility, own);
}
