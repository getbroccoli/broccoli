import { useState } from "react";

import type { DocumentCategoryKind } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { categoryNameMessage, CategoryDraftDialog } from "../CategoryDraftDialog";
import type { CategoryDraft } from "../visibility";
import { type CategoryChoice, ownNameRefusal, withOwnChoice } from "./categoryChoices";
import { CategoryChecklist } from "./CategoryChecklist";

type Props = {
  choices: CategoryChoice[];
  onChange: (choices: CategoryChoice[]) => void;
};

/** The wizard's second step: the company and employee categories to start with, side by side. */
export function ChooseCategories({ choices, onChange }: Props) {
  const [dialog, setDialog] = useState<{
    kind: DocumentCategoryKind;
    editing?: CategoryChoice;
    opener?: HTMLElement;
  } | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);

  const save = (draft: CategoryDraft) => {
    const refusal = ownNameRefusal(draft.name, choices, dialog?.editing);
    if (refusal) {
      setNameError(categoryNameMessage(refusal));
      return;
    }
    onChange(withOwnChoice(draft, choices, dialog?.editing));
    close();
  };
  const close = () => {
    setDialog(null);
    setNameError(null);
  };
  const edit = (editing: CategoryChoice, opener: HTMLElement) =>
    setDialog({ kind: editing.kind, editing, opener });
  const toggle = (toggled: CategoryChoice) =>
    onChange(
      choices.map((choice) =>
        choice === toggled ? { ...choice, chosen: !choice.chosen } : choice,
      ),
    );

  return (
    <>
      <div className="grid gap-3.5 lg:grid-cols-[2fr_3fr] lg:gap-5">
        <CategoryChecklist
          title={t("settings.documents.companyDocuments")}
          hint={t("documents.setup.companyHint")}
          choices={choices.filter(({ kind }) => kind === "COMPANY_DOCUMENTS")}
          onToggle={toggle}
          onEdit={edit}
          onAddOwn={() => setDialog({ kind: "COMPANY_DOCUMENTS" })}
        />
        <CategoryChecklist
          title={t("settings.documents.employeeDocuments")}
          hint={t("documents.setup.employeeHint")}
          choices={choices.filter(({ kind }) => kind === "EMPLOYEE_DOCUMENTS")}
          onToggle={toggle}
          onEdit={edit}
          onAddOwn={() => setDialog({ kind: "EMPLOYEE_DOCUMENTS" })}
        />
      </div>
      {dialog && (
        <CategoryDraftDialog
          {...dialog}
          suggestionKey={dialog.editing?.suggestion?.key}
          nameError={nameError}
          onSave={save}
          onClose={close}
        />
      )}
    </>
  );
}
