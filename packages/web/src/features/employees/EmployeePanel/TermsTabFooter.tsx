import {
  companyToday,
  type EmploymentTermsPart,
  type TermsTabEdit,
} from "@getbroccoli/web-sdk/terms";

import { saveLine } from "../ChangeTermsForm";

import { EditFooter, type OwnWeekEdit, type TermsChange } from "./EmploymentTermsTab";
import { useModuleSaveNotes } from "./moduleParts";

type Props = {
  termsChange: TermsChange;
  weekEdit: OwnWeekEdit;
  /** Each module's edit, by its part. */
  partEdits: Map<EmploymentTermsPart, TermsTabEdit>;
  firstName: string;
};

/** The panel's footer while an edit on the Employment terms tab is open; nothing otherwise. */
export function TermsTabFooter({ termsChange, weekEdit, partEdits, firstName }: Props) {
  const saveNotes = useModuleSaveNotes();
  if (termsChange.open) {
    const startDate = termsChange.value.startDate;
    return (
      <div className="border-t border-border px-4 py-3">
        <EditFooter
          line={
            termsChange.ready
              ? saveLine({
                  firstName,
                  termsName: termsChange.termsName,
                  startDate,
                  notes: saveNotes({ firstName, startDate, today: companyToday() }),
                  ownSettings: termsChange.ownSettings,
                  noWeekNotes: termsChange.noWeekNotes,
                })
              : null
          }
          ready={termsChange.ready}
          saving={termsChange.saving}
          onCancel={termsChange.close}
          onSave={() => void termsChange.save()}
        />
      </div>
    );
  }
  const edit = weekEdit.mode
    ? weekEdit
    : ([...partEdits.values()].find(({ mode }) => mode !== null) ?? null);
  if (!edit) return null;
  return (
    <div className="border-t border-border px-4 py-3">
      <EditFooter
        line={edit.line}
        ready={edit.line !== null}
        saving={edit.saving}
        onCancel={edit.close}
        onSave={() => void edit.save()}
      />
    </div>
  );
}
