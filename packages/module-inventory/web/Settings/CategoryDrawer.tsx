import { PayloadFailure, usePayloadMutation } from "@getbroccoli/web-sdk/data";
import { DrawerForm, FieldError, Input, Label, Switch } from "@getbroccoli/web-sdk/ui";
import { Tag } from "@phosphor-icons/react";
import { type RefObject, useRef, useState } from "react";
import { toast } from "sonner";

import {
  CallInventoryPageActionDocument,
  InventoryCategoriesDocument,
} from "../__generated__/graphql";
import { t } from "../i18n";

import { actionMessage } from "./actionMessage";
import { type CategoryRow, drawerSubtitle } from "./categoryFields";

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

  const save = async () => {
    const valuesJson = category
      ? {
          categoryId: category.id,
          // Only what changed here, so a change someone else saved meanwhile stays.
          ...(name !== category.name && { name }),
          ...(active !== category.active && { active }),
        }
      : { name };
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
    <DrawerForm
      icon={<Tag size={20} />}
      title={category?.name ?? t("settings.inventory.add")}
      subtitle={category && drawerSubtitle(category.assets)}
      className="max-w-md"
      busy={called.loading}
      unsaved={name !== (category?.name ?? "") || active !== (category?.active ?? true)}
      canSave={name.trim() !== ""}
      initialFocus={nameInput}
      onSave={() => void save()}
      onClose={onClose}
    >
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
    </DrawerForm>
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
      <p className="text-sm [overflow-wrap:anywhere] text-muted-foreground">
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
