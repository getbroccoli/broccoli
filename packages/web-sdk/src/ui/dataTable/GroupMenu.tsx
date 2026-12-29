import { Rows } from "@phosphor-icons/react";

import { t } from "../../copy";
import { cn } from "../class-names";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "../dropdown-menu";

import { TOUCH_ROWS } from "./touchRows";
import { TableToolbarButton } from "./TableToolbarButton";

type Props = {
  /** The fields a list may group by; `unavailable` says why one cannot be picked now. */
  fields: readonly { name: string; label: string; unavailable?: string }[];
  /** The field the list groups by; undefined when it does not group. */
  value: string | undefined;
  onChange: (field: string | undefined) => void;
};

/** "Group · Status": None, then each field the list may group its rows by. */
export function GroupMenu({ fields, value, onChange }: Props) {
  const current = fields.find(({ name }) => name === value);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<TableToolbarButton icon={<Rows aria-hidden />} label={t("table.group")} />}
      >
        {t("table.group")}
        {current && <span className="text-muted-foreground"> · {current.label}</span>}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className={cn("w-56", TOUCH_ROWS)}>
        <DropdownMenuGroup>
          <DropdownMenuLabel>{t("table.groupBy")}</DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={current?.name ?? ""}
            onValueChange={(name: string) => onChange(name || undefined)}
          >
            <DropdownMenuRadioItem value="" closeOnClick>
              {t("table.groupNone")}
            </DropdownMenuRadioItem>
            {fields.map(({ name, label, unavailable }) => (
              <DropdownMenuRadioItem
                key={name}
                value={name}
                disabled={Boolean(unavailable)}
                closeOnClick
              >
                <span className="grid">
                  {label}
                  {unavailable && (
                    <span className="text-xs text-muted-foreground">{unavailable}</span>
                  )}
                </span>
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
