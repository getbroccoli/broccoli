import { CaretDown, CaretRight } from "@phosphor-icons/react";
import { useState } from "react";
import { Button, Checkbox, cn, StatusPill } from "@getbroccoli/web-sdk/ui";

import { t } from "../i18n";

import type { OfferedModel } from "./setupChoices";

type Props = {
  model: OfferedModel;
  ticked: boolean;
  /** The company has a model of this name, so it can't be ticked. */
  alreadyAdded: boolean;
  onToggle: () => void;
};

/** A common model to tick, with its manufacturer and category behind the button at its end. */
export function ModelRow({ model, ticked, alreadyAdded, onToggle }: Props) {
  const [open, setOpen] = useState(false);
  const Caret = open ? CaretDown : CaretRight;
  return (
    <li className="border-t border-border">
      <div className="flex min-h-11 items-center text-[13px] hover:bg-row-hover">
        <label
          className={cn(
            "flex min-w-0 flex-1 items-center gap-4 self-stretch py-2 pl-3.5 font-medium",
            alreadyAdded ? "text-muted-foreground" : "cursor-pointer",
          )}
        >
          <Checkbox
            checked={ticked || alreadyAdded}
            disabled={alreadyAdded}
            onCheckedChange={onToggle}
          />
          <span className="min-w-0 flex-1">{model.name}</span>
          {alreadyAdded && <StatusPill tone="NEUTRAL">{t("inventorySetup.pick.added")}</StatusPill>}
        </label>
        <Button
          type="button"
          variant="ghost"
          aria-expanded={open}
          aria-label={t("inventorySetup.pick.details", { name: model.name })}
          onClick={() => setOpen(!open)}
          className="mx-1.5 size-9 max-md:size-11"
        >
          <Caret size={14} aria-hidden />
        </Button>
      </div>
      {open && (
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-1 pr-3.5 pb-3 pl-[46px] text-[13px]">
          <dt className="text-muted-foreground">{t("inventorySetup.step.manufacturer")}</dt>
          <dd>{model.manufacturer ?? t("inventorySetup.pick.none")}</dd>
          <dt className="text-muted-foreground">{t("inventorySetup.step.category")}</dt>
          <dd>{model.categoryName}</dd>
        </dl>
      )}
    </li>
  );
}
