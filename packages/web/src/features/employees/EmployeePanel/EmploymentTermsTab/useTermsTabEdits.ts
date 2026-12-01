import { type TermsTabEdit, useWebModules } from "@/lib/modules";

import { type OwnWeekEdit, useOwnWeekEdit } from "./useOwnWeekEdit";
import { type TermsChange, useTermsChange } from "./useTermsChange";

/** The edits on a person's Employment terms tab, of which only one is open at a time. */
export interface TermsTabEdits {
  termsChange: TermsChange;
  weekEdit: OwnWeekEdit;
  /** Each module's edit, such as time off's own rules, by module id. */
  partEdits: Map<string, TermsTabEdit>;
  /** How many hold changes, so leaving asks first. */
  changedCount: number;
  /** One is open, so the panel's footer is theirs. */
  open: boolean;
  close: () => void;
}

/** The person's Employment terms tab edits: Change terms, their own week and each module's. */
export function useTermsTabEdits(person: { employeeId: string; firstName: string }): TermsTabEdits {
  const termsChange = useTermsChange(person);
  const weekEdit = useOwnWeekEdit(person);
  const partEdits = useModuleTermsEdits(person);
  const edits = [termsChange, weekEdit, ...partEdits.values()];
  return {
    termsChange,
    weekEdit,
    partEdits,
    changedCount: edits.filter(({ changed }) => changed).length,
    open: termsChange.open || weekEdit.mode !== null || [...partEdits.values()].some(isOpen),
    close: () => {
      for (const edit of edits) edit.close();
    },
  };
}

/** Whether a module's edit is open. */
export function isOpen(edit: TermsTabEdit): boolean {
  return edit.mode !== null;
}

/** Each enabled module's edit on the tab. */
function useModuleTermsEdits(person: { employeeId: string; firstName: string }) {
  const parts = useWebModules().flatMap(({ id, employmentTerms }) =>
    employmentTerms ? [{ id, useEdit: employmentTerms.useEdit }] : [],
  );
  const edits = new Map<string, TermsTabEdit>();
  // The modules are fixed for the page's life, so each render calls the same hooks in order.
  // eslint-disable-next-line react-hooks/rules-of-hooks -- see above
  for (const { id, useEdit } of parts) edits.set(id, useEdit(person));
  return edits;
}
