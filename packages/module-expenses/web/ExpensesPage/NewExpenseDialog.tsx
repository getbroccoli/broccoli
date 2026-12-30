import { useNavigate } from "@getbroccoli/web-sdk/router";
import {
  Button,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DiscardDialog,
  DiscardPrompt,
} from "@getbroccoli/web-sdk/ui";
import { ArrowLeft } from "@phosphor-icons/react";
import { type ReactNode, useId, useState } from "react";
import { toast } from "sonner";

import { t } from "../i18n";

import { claimSaved, type SavedExpense } from "./claimSaved";
import { closeOutcome } from "./newExpenseClose";
import { useClaimExpenses } from "./useClaimExpenses";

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
  /** Holds Claim now back, such as while a receipt is read. */
  claimBlocked?: boolean;
  /** What stops a claim of the fields as they stand; the footer says it instead of what Claim now does. */
  claimBlockText?: string | null;
  onBack?: () => void;
  /** Deletes the draft, when there is one, before the dialog closes. */
  onDiscard?: () => Promise<void>;
  onClose: () => void;
  children: (form: DraftForm) => ReactNode;
};

/** What the dialog's form needs: its id, and the save to call when it is submitted. */
export type DraftForm = {
  formId: string;
  /**
   * Runs the write, then closes with the toast that fits Save or Close, or claims what was saved
   * for Claim now. Rethrows a failed write.
   */
  save: (write: () => Promise<SavedExpense | null>) => Promise<void>;
};

/**
 * A New expense dialog. Closing keeps a draft: nothing typed closes, a valid form saves a draft
 * first, an invalid one asks before dropping the changes.
 */
export function NewExpenseDialog({
  title,
  wide,
  drafted,
  changed,
  invalid,
  note,
  saving: writing,
  claimBlocked = false,
  claimBlockText = null,
  onBack,
  onDiscard,
  onClose,
  children,
}: Props) {
  const formId = useId();
  const noteId = useId();
  const navigate = useNavigate();
  const { claim, loading: claiming } = useClaimExpenses();
  const saving = writing || claiming;
  const [unfinishedClose, setUnfinishedClose] = useState(false);
  const [failedClose, setFailedClose] = useState(false);
  const [asking, setAsking] = useState<"back" | "close" | null>(null);
  const showInvalid = invalid ?? unfinishedClose;
  const form = () => document.getElementById(formId) as HTMLFormElement | null;

  const leave = (back: boolean) => (back ? onBack : onClose)?.();
  // Back follows the close rule: nothing typed goes back, valid input is kept as a draft first.
  const close = (back = false) => {
    if (saving) return;
    const shown = form();
    const outcome = closeOutcome({ changed, valid: shown?.checkValidity() ?? false });
    if (outcome === "nothing") leave(back);
    else if (outcome === "ask") {
      setAsking(back ? "back" : "close");
      setUnfinishedClose(true);
    } else {
      // requestSubmit runs the form's submit handler, and so save, before it returns.
      if (shown) shown.dataset.closing = back ? "back" : "close";
      shown?.requestSubmit();
    }
  };
  const save: DraftForm["save"] = async (write) => {
    const shown = form();
    const closing = shown?.dataset.closing;
    const claimNow = closing === "claim";
    const asDraft = closing !== undefined && !claimNow;
    delete shown?.dataset.closing;
    let saved: SavedExpense | null;
    try {
      saved = await write();
    } catch (error) {
      // The form shows why; a close stays open so nothing typed is lost.
      if (asDraft) setFailedClose(true);
      throw error;
    }
    if (claimNow && saved) {
      const outcome = await claimSaved(saved, claim);
      onClose();
      if (outcome.claimed) return;
      toast(t("newExpense.savedNotClaimed", { reason: outcome.reason }));
      void navigate({
        to: "/expenses/$expenseId",
        params: { expenseId: saved.id },
        ignoreBlocker: true,
      });
      return;
    }
    toast(asDraft ? t("newExpense.savedDraft") : t("newExpense.saved"));
    leave(closing === "back");
  };
  const submitToClaim = () => {
    const shown = form();
    // An invalid form never submits, so the mark would wrongly wait for the next Save.
    if (!shown?.reportValidity()) return;
    shown.dataset.closing = "claim";
    shown.requestSubmit();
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
        <DiscardPrompt unsaved={changed} saving={saving} />
        {/* Drops only the changes: a dropped receipt's draft stays, and the footer's Discard deletes it. */}
        <DiscardDialog
          open={asking !== null}
          onDiscard={() => leave(asking === "back")}
          onKeepEditing={() => setAsking(null)}
        />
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
          // After closing an unfinished form, every field still to fill in shows red.
          className={
            showInvalid
              ? "contents [&_:is(input,textarea,select):invalid]:border-destructive"
              : "contents"
          }
          onChange={() => setUnfinishedClose(false)}
        >
          {children({ formId, save })}
        </div>
        <DialogFooter className="items-center sm:justify-between">
          <p
            id={noteId}
            role={showInvalid ? "alert" : undefined}
            className={showInvalid ? "text-sm text-destructive" : "text-sm text-muted-foreground"}
          >
            {showInvalid
              ? t(drafted ? "newExpense.fixToSave" : "newExpense.fixToKeep")
              : `${note} ${claimBlockText ?? t("newExpense.claimNowNote")}`}
          </p>
          <div className="ml-auto flex shrink-0 gap-2">
            {(drafted || failedClose || showInvalid) && (
              <Button
                type="button"
                variant="ghost"
                disabled={saving}
                onClick={() => void discard()}
              >
                {t("newExpense.discard")}
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              aria-describedby={noteId}
              disabled={saving || claimBlocked}
              onClick={submitToClaim}
            >
              {t("newExpense.claimNow")}
            </Button>
            <Button type="submit" form={formId} disabled={saving}>
              {t("newExpense.save")}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
