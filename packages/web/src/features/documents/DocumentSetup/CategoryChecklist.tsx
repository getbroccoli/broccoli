import { PencilSimple, Plus } from "@phosphor-icons/react";
import { Button, Checkbox } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

import { SensitiveTag } from "../SensitiveTag";
import { visibilityText } from "../visibility";
import type { CategoryChoice } from "./categoryChoices";

type Props = {
  title: string;
  hint: string;
  choices: CategoryChoice[];
  onToggle: (choice: CategoryChoice) => void;
  onEdit?: (choice: CategoryChoice) => void;
  onAddOwn: () => void;
};

const ROW =
  "grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4 px-3.5 md:grid-cols-[auto_minmax(0,1.1fr)_minmax(0,1fr)]";

/** One kind's categories to tick, with who can see each, and a way to add another. */
export function CategoryChecklist({ title, hint, choices, onToggle, onEdit, onAddOwn }: Props) {
  return (
    <section
      aria-label={title}
      className="self-start overflow-hidden rounded-xl border border-border shadow-xs"
    >
      <header className="border-b border-border px-3.5 py-3">
        <h2 className="text-[15px] font-semibold">{title}</h2>
        <p className="hidden text-[13px] text-muted-foreground md:block">{hint}</p>
      </header>
      <div
        aria-hidden
        className={`${ROW} ${onEdit ? "pr-14" : ""} hidden h-9 border-b border-border text-[11px] tracking-wide text-muted-foreground uppercase md:grid`}
      >
        <span className="w-4" />
        <span>{t("documents.list.category")}</span>
        <span>{t("documents.visibility.label")}</span>
      </div>
      <ul>
        {choices.map((choice) => (
          <li
            key={choice.suggestionKey ?? choice.name}
            className="flex items-center border-b border-border"
          >
            <label
              className={`${ROW} min-w-0 flex-1 min-h-11 cursor-pointer py-2 text-[13px] hover:bg-row-hover`}
            >
              <Checkbox
                checked={choice.chosen}
                onCheckedChange={() => onToggle(choice)}
                className="row-span-2 md:row-span-1"
              />
              <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1 font-medium [overflow-wrap:anywhere]">
                {choice.name}
                {choice.sensitive && <SensitiveTag />}
              </span>
              <span className="col-start-2 text-muted-foreground md:col-start-3">
                {onEdit && choice.sensitive
                  ? t("documents.setup.sensitiveReaders")
                  : visibilityText(choice.visibility)}
              </span>
            </label>
            {onEdit && (
              <Button
                type="button"
                className="mr-2"
                size="icon-sm"
                variant="ghost"
                aria-label={t("documents.setup.edit", { name: choice.name })}
                onClick={() => onEdit(choice)}
              >
                <PencilSimple aria-hidden />
              </Button>
            )}
          </li>
        ))}
      </ul>
      <Button type="button" variant="ghost" className="m-1.5" onClick={onAddOwn}>
        <Plus aria-hidden />
        {t("documents.setup.addOwn")}
      </Button>
    </section>
  );
}
