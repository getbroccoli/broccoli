import { PayloadFailure, usePayloadMutation } from "@getbroccoli/web-sdk/data";
import {
  Button,
  FieldError,
  Input,
  Label,
  Sheet,
  SheetContent,
  SheetTitle,
  Switch,
} from "@getbroccoli/web-sdk/ui";
import { Tag, X } from "@phosphor-icons/react";
import { type FormEvent, type RefObject, useRef, useState } from "react";
import { toast } from "sonner";

import {
  CallInventoryPageActionDocument,
  InventoryCategoriesDocument,
} from "../__generated__/graphql";
import { t } from "../i18n";

import { actionMessage } from "./actionMessage";
import { type CategoryRow, drawerSubtitle } from "./categoryFields";

/** Full screen on a phone, as the other Settings drawers are. */
const SHEET =
  "flex max-w-md flex-col max-md:inset-0 max-md:w-full max-md:max-w-none max-md:rounded-none max-md:border-0";

type Props = {
  /** Null: a new category. */
  category: CategoryRow | null;
  onClose: () => void;
};

/** Rename a category or add one, and switch an existing one active or inactive. */
export function CategoryDrawer({ category, onClose }: Props) {
  const [name, setName] = useState(category?.name ?? "");
  const [active, setActive] = useState(category?.active ?? true);
  const [call, called] = usePayloadMutation(CallInventoryPageActionDocument, {
    refetch: [InventoryCategoriesDocument],
  });
  const refusal = called.payloadError
    ? actionMessage(new PayloadFailure(called.payloadError), t("settings.inventory.saveFailed"))
    : undefined;
  const nameInput = useRef<HTMLInputElement>(null);
  const close = () => !called.loading && onClose();

  const save = async (event: FormEvent) => {
    event.preventDefault();
    const valuesJson = category ? { categoryId: category.id, name, active } : { name };
    try {
      await call({
        variables: {
          input: {
            action: category ? "inventory.changeCategory" : "inventory.addCategory",
            valuesJson,
          },
        },
      });
      toast(category ? t("settings.inventory.saved") : t("settings.inventory.added"));
      onClose();
    } catch {
      // The drawer shows the refusal.
    }
  };

  return (
    <Sheet open onOpenChange={(open) => !open && close()}>
      <SheetContent aria-describedby={undefined} className={SHEET} initialFocus={nameInput}>
        <form onSubmit={(event) => void save(event)} className="flex min-h-0 flex-1 flex-col">
          <DrawerHeader
            title={category?.name ?? t("settings.inventory.add")}
            subtitle={category ? drawerSubtitle(category.assets) : null}
            onClose={close}
          />
          <div className="flex flex-1 flex-col gap-6 overflow-y-auto px-6 py-6">
            <NameField
              name={name}
              disabled={called.loading}
              error={refusal}
              inputRef={nameInput}
              onChange={setName}
            />
            {category && (
              <div className="flex items-center gap-3">
                <Switch
                  id="category-active"
                  checked={active}
                  disabled={called.loading}
                  onCheckedChange={setActive}
                />
                <Label htmlFor="category-active">{t("settings.inventory.active")}</Label>
              </div>
            )}
            {category && <ShownFields category={category} />}
            {called.error && !refusal && (
              <p role="alert" className="text-sm text-destructive">
                {t("settings.inventory.saveFailed")}
              </p>
            )}
          </div>
          <footer className="flex justify-end gap-3 border-t border-border px-6 py-3">
            <Button type="button" variant="outline" disabled={called.loading} onClick={close}>
              {t("settings.inventory.cancel")}
            </Button>
            <Button type="submit" disabled={called.loading || name.trim() === ""}>
              {t("settings.inventory.save")}
            </Button>
          </footer>
        </form>
      </SheetContent>
    </Sheet>
  );
}

function DrawerHeader({
  title,
  subtitle,
  onClose,
}: {
  title: string;
  subtitle: string | null;
  onClose: () => void;
}) {
  return (
    <header className="flex items-start gap-4 border-b border-border px-6 py-5">
      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
        <Tag aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <SheetTitle className="truncate">{title}</SheetTitle>
        {subtitle && <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>}
      </div>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label={t("settings.inventory.close")}
        onClick={onClose}
      >
        <X />
      </Button>
    </header>
  );
}

function NameField({
  name,
  disabled,
  error,
  inputRef,
  onChange,
}: {
  name: string;
  disabled: boolean;
  error: string | undefined;
  inputRef: RefObject<HTMLInputElement | null>;
  onChange: (name: string) => void;
}) {
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor="category-name">{t("settings.inventory.name")}</Label>
      <Input
        id="category-name"
        ref={inputRef}
        required
        maxLength={60}
        value={name}
        disabled={disabled}
        aria-invalid={error !== undefined}
        aria-describedby={error ? "category-name-error" : undefined}
        onChange={(event) => onChange(event.target.value)}
      />
      <FieldError id="category-name-error" message={error} />
    </div>
  );
}

function ShownFields({ category }: { category: CategoryRow }) {
  return (
    <div className="flex flex-col gap-3">
      <h3 className="text-sm font-medium">{t("settings.inventory.shown")}</h3>
      {category.fields.length === 0 && (
        <p className="text-sm text-muted-foreground">{t("settings.inventory.fields.none")}</p>
      )}
      {category.fields.length > 0 && (
        <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border">
          {category.fields.map((field) => (
            <li
              key={field.name}
              className="flex items-center justify-between gap-3 px-3 py-2 text-sm"
            >
              <span className="min-w-0 truncate">{field.label}</span>
              <span className="shrink-0 text-muted-foreground">{field.source}</span>
            </li>
          ))}
        </ul>
      )}
      <p className="text-sm text-muted-foreground">
        {t("settings.inventory.own.before")}{" "}
        <a
          href="/settings/custom-fields?record=inventory.Asset"
          className="text-foreground underline"
        >
          {t("settings.inventory.own.link")}
        </a>{" "}
        {t("settings.inventory.own.after", { name: category.name })}
      </p>
    </div>
  );
}
