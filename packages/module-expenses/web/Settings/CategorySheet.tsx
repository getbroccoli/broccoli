import { moneyAmountText } from "@getbroccoli/web-sdk/format";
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
  type ExpenseLimitAction,
  type ExpenseLimitBasis,
  ExpenseFormDocument,
  UpdateExpenseCategoryDocument,
} from "../__generated__/graphql";
import { SELECT_CLASS } from "../ExpensePage/fieldStyles";
import { failureText } from "../failureText";
import { t } from "../i18n";

import { LIMIT_ACTION_TEXT } from "./limitActionText";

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
  const [limit, setLimit] = useState<LimitDraft>(limitDraft(category?.limit ?? null));
  const [create, created] = usePayloadMutation(CreateExpenseCategoryDocument, REFETCH);
  const [update, updated] = usePayloadMutation(UpdateExpenseCategoryDocument, REFETCH);
  const busy = created.loading || updated.loading;
  const failed = category ? updated : created;
  const failure = failureText(failed);
  const limitRefused = refusesLimit(failed.payloadError);
  // A save in flight keeps the drawer open, so its refusal still shows.
  const close = () => !busy && onClose();

  const save = async (event: FormEvent) => {
    event.preventDefault();
    const values = {
      name: name.trim(),
      ledgerCode: ledgerCode.trim() || null,
      limit: limitInput(limit),
    };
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
                maxLength={60}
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
            <LimitFields limit={limit} refused={limitRefused} disabled={busy} onChange={setLimit} />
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
            {failure && !limitRefused && (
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

const BASES: readonly ExpenseLimitBasis[] = ["PER_EXPENSE", "PER_DAY", "PER_MONTH"];
const ACTIONS: readonly ExpenseLimitAction[] = ["WARN", "PAY_UP_TO_LIMIT", "BLOCK"];

type LimitDraft = {
  amount: string;
  basis: ExpenseLimitBasis;
  action: ExpenseLimitAction;
};

type SavedLimit = {
  amount: { minor: string; currency: string };
  basis: ExpenseLimitBasis;
  action: ExpenseLimitAction;
};

function limitDraft(limit: SavedLimit | null): LimitDraft {
  return {
    amount: limit ? moneyAmountText(limit.amount) : "",
    basis: limit?.basis ?? "PER_EXPENSE",
    action: limit?.action ?? "WARN",
  };
}

/** An empty amount clears the limit. Basis and action apply only with an amount. */
function limitInput(draft: LimitDraft): LimitDraft | null {
  const amount = draft.amount.trim();
  if (amount === "") return null;
  return { amount, basis: draft.basis, action: draft.action };
}

type SaveRefusal = { __typename: string; fields?: readonly { field: string }[] };

function refusesLimit(error: SaveRefusal | null): boolean {
  return error?.fields?.some(({ field }) => field === "limit") ?? false;
}

function perLabel(basis: ExpenseLimitBasis): string {
  if (basis === "PER_DAY") return t("settings.expenses.limit.per.PER_DAY");
  if (basis === "PER_MONTH") return t("settings.expenses.limit.per.PER_MONTH");
  return t("settings.expenses.limit.per.PER_EXPENSE");
}

function LimitFields({
  limit,
  refused,
  disabled,
  onChange,
}: {
  limit: LimitDraft;
  /** The save refused the amount. */
  refused: boolean;
  disabled: boolean;
  onChange: (limit: LimitDraft) => void;
}) {
  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        <div className="flex flex-col gap-2">
          <Label htmlFor="category-limit">{t("settings.expenses.limit")}</Label>
          <Input
            id="category-limit"
            inputMode="decimal"
            value={limit.amount}
            disabled={disabled}
            aria-invalid={refused}
            aria-describedby={refused ? "category-limit-error" : undefined}
            onChange={(event) => onChange({ ...limit, amount: event.target.value })}
          />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="category-per">{t("settings.expenses.per")}</Label>
          <select
            id="category-per"
            className={SELECT_CLASS}
            value={limit.basis}
            disabled={disabled}
            onChange={(event) =>
              onChange({ ...limit, basis: event.target.value as ExpenseLimitBasis })
            }
          >
            {BASES.map((basis) => (
              <option key={basis} value={basis}>
                {perLabel(basis)}
              </option>
            ))}
          </select>
        </div>
      </div>
      {refused && (
        <p id="category-limit-error" role="alert" className="-mt-4 text-sm text-destructive">
          {t("settings.expenses.limit.invalid")}
        </p>
      )}
      <div className="flex flex-col gap-2">
        <Label htmlFor="category-action">{t("settings.expenses.overLimit")}</Label>
        <select
          id="category-action"
          className={SELECT_CLASS}
          value={limit.action}
          disabled={disabled}
          aria-describedby="category-action-hint"
          onChange={(event) =>
            onChange({ ...limit, action: event.target.value as ExpenseLimitAction })
          }
        >
          {ACTIONS.map((action) => (
            <option key={action} value={action}>
              {LIMIT_ACTION_TEXT[action].label}
            </option>
          ))}
        </select>
        <p id="category-action-hint" className="text-xs text-muted-foreground">
          {LIMIT_ACTION_TEXT[limit.action].hint}
        </p>
      </div>
    </>
  );
}
