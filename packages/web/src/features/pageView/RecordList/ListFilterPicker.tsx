import type { RecordListFilter } from "@getbroccoli/web-sdk/pages";
import { Button, Popover, PopoverContent, PopoverTrigger } from "@getbroccoli/web-sdk/ui";
import { FunnelSimple } from "@phosphor-icons/react";
import { useState } from "react";

import { t } from "@/i18n";

import type { ListField } from "../listField";
import { ListFilterValue } from "./ListFilterValue";
import { viewerFilterSchema } from "./viewerFilterOf";

type Props = {
  fields: readonly ListField[];
  disabled: boolean;
  onAdd: (condition: RecordListFilter) => void;
};

/** The toolbar's Filter button and its field and value picker. */
export function ListFilterPicker({ fields, disabled, onAdd }: Props) {
  const offered = fields.filter((field) => viewerFilterSchema(field));
  const [open, setOpen] = useState(false);
  const [name, setName] = useState<string>();
  const field = offered.find((field) => field.name === name);

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setName(undefined);
      }}
    >
      <PopoverTrigger
        render={
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={disabled || offered.length === 0}
          />
        }
      >
        <FunnelSimple aria-hidden />
        {t("processes.list.filter")}
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 gap-2 p-3">
        {field ? (
          <>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="justify-start"
              onClick={() => setName(undefined)}
            >
              {t("processes.list.backToFields")}
            </Button>
            <p className="px-2 text-sm font-medium">{field.label}</p>
            <ListFilterValue
              key={field.name}
              field={field}
              onAdd={(condition) => {
                onAdd(condition);
                setOpen(false);
                setName(undefined);
              }}
            />
          </>
        ) : (
          <div className="grid max-h-56 gap-1 overflow-auto">
            {offered.map(({ name, label }) => (
              <Button
                key={name}
                type="button"
                variant="ghost"
                size="sm"
                className="justify-start"
                onClick={() => setName(name)}
              >
                {label}
              </Button>
            ))}
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}
