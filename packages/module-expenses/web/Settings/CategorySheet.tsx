import { usePayloadMutation } from "@getbroccoli/web-sdk/data";
import {
  Button,
  Input,
  Label,
  Sheet,
  SheetContent,
  SheetTitle,
  Switch,
} from "@getbroccoli/web-sdk/ui";
import { X } from "@phosphor-icons/react";
import { type FormEvent, useState } from "react";
import { toast } from "sonner";

import {
  CreateExpenseCategoryDocument,
  ExpenseCategoriesDocument,
  type ExpenseCategoryPartsFragment,
  ExpenseFormDocument,
  UpdateExpenseCategoryDocument,
} from "../__generated__/graphql";
import { t } from "../i18n";

/** Full screen on a phone, as the other Settings drawers are. */
const SHEET =
  "max-w-md max-md:inset-0 max-md:w-full max-md:max-w-none max-md:rounded-none max-md:border-0";
const REFETCH = { refetch: [ExpenseCategoriesDocument, ExpenseFormDocument] };

type Props = {
  /** Null: a new category. */
  category: ExpenseCategoryPartsFragment | null;
  onClose: () => void;
};

/** A category to add or change, in its drawer; a category is turned off, never deleted. */
export function CategorySheet({ category, onClose }: Props) {
  const [name, setName] = useState(category?.name ?? "");
  const [ledgerCode, setLedgerCode] = useState(category?.ledgerCode ?? "");
  const [active, setActive] = useState(category?.active ?? true);
  const [create, created] = usePayloadMutation(CreateExpenseCategoryDocument, REFETCH);
  const [update, updated] = usePayloadMutation(UpdateExpenseCategoryDocument, REFETCH);
  const busy = created.loading || updated.loading;
  const failed = category ? updated : created;
  const failure = failed.payloadError?.message ?? failed.error?.message;
  // A save in flight keeps the drawer open, so its refusal still shows.
  const close = () => !busy && onClose();

  const save = async (event: FormEvent) => {
    event.preventDefault();
    const values = { name: name.trim(), ledgerCode: ledgerCode.trim() || null };
    try {
      await (category
        ? update({ variables: { input: { id: category.id, ...values, active } } })
        : create({ variables: { input: values } }));
      toast(t("settings.expenses.saved"));
      onClose();
    } catch {
      // The drawer shows the failure.
    }
  };

  return (
    <Sheet open onOpenChange={(open) => !open && close()}>
      <SheetContent aria-describedby={undefined} className={SHEET}>
        <form onSubmit={(event) => void save(event)} className="flex min-h-0 flex-1 flex-col">
          <header className="flex items-center gap-4 border-b border-border px-6 py-5">
            <SheetTitle className="min-w-0 flex-1 truncate">
              {category ? name.trim() || category.name : t("settings.expenses.newCategory")}
            </SheetTitle>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={t("settings.expenses.close")}
              onClick={close}
            >
              <X />
            </Button>
          </header>
          <div className="flex flex-1 flex-col gap-6 overflow-y-auto px-6 py-6">
            <div className="flex flex-col gap-2">
              <Label htmlFor="category-name">{t("settings.expenses.name")}</Label>
              <Input
                id="category-name"
                required
                maxLength={100}
                value={name}
                disabled={busy}
                onChange={(event) => setName(event.target.value)}
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="category-ledger">{t("settings.expenses.ledger")}</Label>
              <Input
                id="category-ledger"
                maxLength={50}
                value={ledgerCode}
                disabled={busy}
                aria-describedby="category-ledger-hint"
                onChange={(event) => setLedgerCode(event.target.value)}
              />
              <p id="category-ledger-hint" className="text-xs text-muted-foreground">
                {t("settings.expenses.ledgerHint")}
              </p>
            </div>
            {category && (
              <div className="flex items-center justify-between gap-3">
                <Label htmlFor="category-active">{t("settings.expenses.active")}</Label>
                <Switch
                  id="category-active"
                  checked={active}
                  disabled={busy}
                  onCheckedChange={setActive}
                />
              </div>
            )}
            {failure && (
              <p role="alert" className="text-sm text-destructive">
                {t("settings.expenses.saveFailed", { message: failure })}
              </p>
            )}
          </div>
          <footer className="flex justify-end gap-3 border-t border-border px-6 py-3">
            <Button type="button" variant="outline" disabled={busy} onClick={close}>
              {t("settings.expenses.cancel")}
            </Button>
            <Button type="submit" disabled={busy || name.trim() === ""}>
              {t("settings.expenses.save")}
            </Button>
          </footer>
        </form>
      </SheetContent>
    </Sheet>
  );
}
