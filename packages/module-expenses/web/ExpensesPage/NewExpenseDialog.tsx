import {
  Button,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@getbroccoli/web-sdk/ui";
import { ArrowLeft } from "@phosphor-icons/react";
import { type ReactNode, useId, useState } from "react";
import { toast } from "sonner";

import { t } from "../i18n";

import { closeOutcome } from "./newExpenseClose";

/** New expense dialogs are full-screen sheets on a phone. */
// A flex column, not the frame's grid, so the footer sinks to the bottom and no row stretches.
export const PHONE_SHEET =
  "max-sm:flex max-sm:h-dvh max-sm:max-h-dvh max-sm:max-w-full max-sm:flex-col max-sm:rounded-none max-sm:[&>[data-slot=dialog-footer]]:mt-auto";

type Props = {
  title: string;
  /** l: fields beside a receipt or a calculation; m: fields alone. */
  wide: boolean;
  /** Whether a draft already exists, such as once a receipt dropped. */
  drafted: boolean;
  /** Whether the fields differ from what is saved. */
  changed: boolean;
  /** A form with its own validation tells us when it has marked fields to fix. */
  invalid?: boolean;
  /** The footer's note while nothing is wrong. */
  note: string;
  saving: boolean;
  onBack?: () => void;
  /** Deletes the draft, when there is one, before the dialog closes. */
  onDiscard?: () => Promise<void>;
  onClose: () => void;
  children: (form: DraftForm) => ReactNode;
};

/** What the dialog's form needs: its id, and the save to call when it is submitted. */
export type DraftForm = {
  formId: string;
  /** Runs the write, then closes with the toast that fits Save or Close. Rethrows a failed write. */
  save: (write: () => Promise<unknown>) => Promise<void>;
};

/**
 * A New expense dialog. Closing keeps a draft: nothing typed closes, a valid form saves a draft
 * first, an invalid one stays open and offers Discard.
 */
export function NewExpenseDialog({
  title,
  wide,
  drafted,
  changed,
  invalid,
  note,
  saving,
  onBack,
  onDiscard,
  onClose,
  children,
}: Props) {
  const formId = useId();
  const [refusedClose, setRefusedClose] = useState(false);
  const showInvalid = invalid ?? refusedClose;
  const form = () => document.getElementById(formId) as HTMLFormElement | null;

  // Back follows the close rule: nothing typed goes back, valid input is kept as a draft first.
  const close = (back = false) => {
    if (saving) return;
    const shown = form();
    const outcome = closeOutcome({ changed, valid: shown?.checkValidity() ?? false });
    if (outcome === "nothing") (back ? onBack : onClose)?.();
    else if (outcome === "stay") {
      shown?.reportValidity();
      setRefusedClose(true);
    } else {
      // requestSubmit runs the form's submit handler, and so save, before it returns.
      if (shown) shown.dataset.closing = back ? "back" : "close";
      shown?.requestSubmit();
    }
  };
  const save: DraftForm["save"] = async (write) => {
    const shown = form();
    const closing = shown?.dataset.closing;
    const asDraft = closing !== undefined;
    delete shown?.dataset.closing;
    try {
      await write();
    } catch (error) {
      // The form shows why; a close stays open so nothing typed is lost.
      if (asDraft) setRefusedClose(true);
      throw error;
    }
    toast(asDraft ? t("newExpense.savedDraft") : t("newExpense.saved"));
    (closing === "back" ? onBack : onClose)?.();
  };
  const discard = async () => {
    try {
      await onDiscard?.();
    } catch {
      toast(t("newExpense.discardFailed"));
      return;
    }
    if (drafted || changed) toast(t("newExpense.discarded"));
    onClose();
  };

  return (
    <Dialog open onOpenChange={(open) => !open && close()}>
      <DialogContent
        size={wide ? "l" : "m"}
        closeLabel={t("newExpense.close")}
        className={wide ? `${PHONE_SHEET} sm:max-w-[960px]` : PHONE_SHEET}
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {onBack && (
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={t("newExpense.back")}
                onClick={() => close(true)}
              >
                <ArrowLeft aria-hidden />
              </Button>
            )}
            {title}
          </DialogTitle>
        </DialogHeader>
        <div
          // While the close is refused, every field it refused shows red.
          className={
            showInvalid
              ? "contents [&_:is(input,textarea,select):invalid]:border-destructive"
              : "contents"
          }
          onChange={() => setRefusedClose(false)}
        >
          {children({ formId, save })}
        </div>
        <DialogFooter className="items-center sm:justify-between">
          <p
            role={showInvalid ? "alert" : undefined}
            className={showInvalid ? "text-sm text-destructive" : "text-sm text-muted-foreground"}
          >
            {showInvalid ? t("newExpense.fixToKeep") : note}
          </p>
          <div className="flex gap-2">
            {(drafted || refusedClose || showInvalid) && (
              <Button
                type="button"
                variant="ghost"
                disabled={saving}
                onClick={() => void discard()}
              >
                {t("newExpense.discard")}
              </Button>
            )}
            <Button type="submit" form={formId} disabled={saving}>
              {t("newExpense.save")}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
