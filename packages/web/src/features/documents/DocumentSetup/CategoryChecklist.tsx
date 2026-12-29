import { PencilSimple, Plus } from "@phosphor-icons/react";
import { SetupChecklist, SetupChecklistRow } from "@getbroccoli/web-sdk/setup";
import { Button } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

import { SensitiveTag } from "../SensitiveTag";
import { categoryVisibilityText } from "../visibility";
import type { CategoryChoice } from "./categoryChoices";

type Props = {
  title: string;
  hint: string;
  choices: CategoryChoice[];
  onToggle: (choice: CategoryChoice) => void;
  onEdit: (choice: CategoryChoice, opener: HTMLElement) => void;
  onAddOwn: () => void;
};

/** One kind's categories to tick, with who can see each, and a way to add another. */
export function CategoryChecklist({ title, hint, choices, onToggle, onEdit, onAddOwn }: Props) {
  return (
    <SetupChecklist
      title={title}
      hint={hint}
      columns={[t("documents.list.category"), t("documents.visibility.label")]}
      hasActions
      footer={
        <Button type="button" variant="ghost" className="m-1.5" onClick={onAddOwn}>
          <Plus aria-hidden />
          {t("documents.setup.addOwn")}
        </Button>
      }
    >
      {choices.map((choice) => (
        <SetupChecklistRow
          key={choice.rowId}
          checked={choice.chosen}
          onToggle={() => onToggle(choice)}
          name={
            <>
              {choice.name}
              {choice.sensitive && <SensitiveTag />}
            </>
          }
          detail={categoryVisibilityText(choice)}
          action={
            <Button
              type="button"
              className="mr-1.5 size-10 md:size-9"
              size="icon-lg"
              variant="ghost"
              aria-label={t("documents.setup.edit", { name: choice.name })}
              onClick={(event) => onEdit(choice, event.currentTarget)}
            >
              <PencilSimple aria-hidden />
            </Button>
          }
        />
      ))}
    </SetupChecklist>
  );
}
