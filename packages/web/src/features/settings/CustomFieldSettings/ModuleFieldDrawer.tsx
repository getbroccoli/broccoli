import { Cube, Info, X } from "@phosphor-icons/react";
import type { ReactNode } from "react";
import { Button, Sheet, SheetContent, SheetTitle } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

import {
  type CustomFieldRecord,
  fieldTypeName,
  inListText,
  moduleNameOf,
  recordCopy,
  typeText,
} from "./customFieldDisplay";
import { CUSTOM_FIELD_SHEET } from "./CustomFieldEditor";
import { ShownRuleText } from "./ShownWhenPicker";

type Props = {
  record: CustomFieldRecord;
  field: CustomFieldRecord["fields"][number];
  /** The modules Settings names, so the drawer shows a module's name rather than its id. */
  modules: readonly { id: string; label: string }[];
  onClose: () => void;
};

/** A module's field, which changes only with its module; people can still fill it in. */
export function ModuleFieldDrawer({ record, field, modules, onClose }: Props) {
  const copy = recordCopy(record.recordType);
  const module = moduleNameOf(modules, field.module);
  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent aria-describedby={undefined} className={CUSTOM_FIELD_SHEET}>
        <header className="flex items-center gap-4 border-b border-border px-6 py-5">
          <span
            aria-hidden
            className="grid size-10 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground"
          >
            <Cube size={20} />
          </span>
          <div className="min-w-0 flex-1">
            <SheetTitle className="truncate">{field.label}</SheetTitle>
            {copy.sublineModule && (
              <p className="truncate text-[13px] text-muted-foreground">
                {t(copy.sublineModule, { type: fieldTypeName(field.type), module })}
              </p>
            )}
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={t("settings.customFields.close")}
            onClick={onClose}
          >
            <X />
          </Button>
        </header>

        <div className="subtle-scrollbar flex flex-1 flex-col gap-5 overflow-y-auto px-6 py-6">
          {copy.moduleNote && (
            <p className="flex items-start gap-2.5 rounded-xl bg-muted px-3.5 py-3 text-sm text-muted-foreground">
              <Info size={18} aria-hidden className="mt-0.5 shrink-0" />
              {t(copy.moduleNote, { module })}
            </p>
          )}
          <div className="max-w-md overflow-hidden rounded-xl border border-border">
            <p className="border-b border-border bg-muted/50 px-4 py-2 text-[13px] font-medium">
              {t("settings.customFields.fieldCard")}
            </p>
            <dl>
              <CardRow label={t("settings.customFields.card.label")}>{field.label}</CardRow>
              <CardRow label={t("settings.customFields.card.type")}>{typeText(field)}</CardRow>
              {copy.on && (
                <CardRow label={t("settings.customFields.card.on")}>{t(copy.on)}</CardRow>
              )}
              {record.hasList && (
                <CardRow label={t("settings.customFields.card.inList")}>
                  {inListText(field.inList)}
                </CardRow>
              )}
              {field.type === "CHOICE" && (
                <CardRow label={t("settings.customFields.card.options")}>
                  <Options options={field.options} />
                </CardRow>
              )}
              {field.shownWhen && (
                <CardRow label={t("settings.customFields.shown.moduleRule")}>
                  <ShownRuleText rule={field.shownWhen} record={record} />
                </CardRow>
              )}
            </dl>
          </div>
        </div>

        <footer className="flex justify-end border-t border-border px-6 py-3 max-md:sticky max-md:bottom-0 max-md:bg-background">
          <Button type="button" variant="outline" onClick={onClose}>
            {t("settings.customFields.close")}
          </Button>
        </footer>
      </SheetContent>
    </Sheet>
  );
}

/** A choice's options in order, an inactive one muted as the list shows it. */
function Options({
  options,
}: {
  options: readonly { id: string; label: string; active: boolean }[];
}) {
  return (
    <span className="flex flex-wrap items-center gap-x-1.5">
      {options.map((option, index) => (
        <span key={option.id} className={option.active ? undefined : "text-muted-foreground"}>
          {index > 0 && <span aria-hidden> · </span>}
          {option.active
            ? option.label
            : `${option.label} ${t("settings.customFields.inactiveOption")}`}
        </span>
      ))}
    </span>
  );
}

function CardRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex gap-4 border-b border-border px-4 py-2.5 text-sm last:border-0">
      <dt className="w-28 shrink-0 text-muted-foreground">{label}</dt>
      <dd className="min-w-0 flex-1">{children}</dd>
    </div>
  );
}
