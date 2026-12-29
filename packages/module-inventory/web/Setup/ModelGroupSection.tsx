import { CaretDown, CaretRight } from "@phosphor-icons/react";
import { useState } from "react";

import { t } from "../i18n";

import { ModelRow } from "./ModelRow";
import type { ModelGroup } from "./setupChoices";

type Props = {
  group: ModelGroup;
  startsOpen: boolean;
  /** Every model ticked and not in the company yet, in this group and the others. */
  picked: readonly string[];
  takenNames: ReadonlySet<string>;
  onToggle: (name: string) => void;
};

/** One manufacturer's or category's models under a head that folds them and counts the ticked ones. */
export function ModelGroupSection({ group, startsOpen, picked, takenNames, onToggle }: Props) {
  const [open, setOpen] = useState(startsOpen);
  const Caret = open ? CaretDown : CaretRight;
  const chosen = group.models.filter(({ name }) => picked.includes(name)).length;
  return (
    <section className="border-t border-border first:border-0">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex min-h-11 w-full items-center gap-2 bg-muted/30 px-3.5 text-left text-[13px] font-semibold outline-none hover:bg-row-hover focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset"
      >
        <Caret size={11} weight="bold" aria-hidden />
        {group.title}
        <span className="font-medium text-muted-foreground">· {group.models.length}</span>
        {chosen > 0 && (
          <span className="ml-auto font-normal text-muted-foreground">
            {t("inventorySetup.pick.chosen", { count: String(chosen) })}
          </span>
        )}
      </button>
      {open && (
        <ul>
          {group.models.map((model) => (
            <ModelRow
              key={model.name}
              model={model}
              ticked={picked.includes(model.name)}
              alreadyAdded={takenNames.has(model.name.toLowerCase())}
              onToggle={() => onToggle(model.name)}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
