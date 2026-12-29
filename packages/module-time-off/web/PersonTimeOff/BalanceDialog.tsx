import { type ReactNode, useId } from "react";
import {
  Button,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@getbroccoli/web-sdk/ui";

import type { AdjustAllowanceMutation } from "../__generated__/graphql";
import { t } from "../i18n";

/** Why the server refused a change to a balance. */
export type BalanceRefusal = NonNullable<
  AdjustAllowanceMutation["timeOff"]["adjustAllowance"]["error"]
>;

type Props = {
  title: string;
  /** The person's first name, and whether the reader is that person. */
  person: { firstName: string; isReader: boolean };
  comment: string;
  onCommentChange: (comment: string) => void;
  refusal: BalanceRefusal | null | undefined;
  saving: boolean;
  canSave: boolean;
  saveLabel: string;
  onSave: () => void;
  onClose: () => void;
  /** The fields that say what changes. */
  children: ReactNode;
};

/** The most a comment holds, as the API allows. */
const MAX_COMMENT_LENGTH = 1_000;

/** A change to a balance, with a comment the person and their managers read. */
export function BalanceDialog({
  title,
  person,
  comment,
  onCommentChange,
  refusal,
  saving,
  canSave,
  saveLabel,
  onSave,
  onClose,
  children,
}: Props) {
  const commentId = useId();
  return (
    <Dialog open onOpenChange={(open) => !open && !saving && onClose()}>
      <DialogContent
        closeLabel={t("people.panel.close")}
        size="m"
        className="max-h-dvh overflow-y-auto max-sm:h-dvh max-sm:max-w-full max-sm:rounded-none"
      >
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <fieldset className="contents" disabled={saving}>
          {children}
          <div className="flex flex-col gap-2">
            <label htmlFor={commentId} className="text-[13px] font-medium text-muted-foreground">
              {t("people.panel.timeOff.adjust.comment")}
            </label>
            <textarea
              id={commentId}
              value={comment}
              maxLength={MAX_COMMENT_LENGTH}
              rows={3}
              required
              aria-describedby={`${commentId}-hint`}
              onChange={(event) => onCommentChange(event.target.value)}
              className="min-h-20 resize-none rounded-lg border border-input bg-transparent px-3 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50"
            />
            <p id={`${commentId}-hint`} className="text-xs text-muted-foreground">
              {person.isReader
                ? t("people.panel.timeOff.adjust.commentHintSelf")
                : t("people.panel.timeOff.adjust.commentHint", { name: person.firstName })}
            </p>
          </div>
        </fieldset>
        {refusal && (
          <p role="alert" className="text-sm text-destructive">
            {refusalMessage(refusal)}
          </p>
        )}
        <DialogFooter>
          <Button variant="ghost" disabled={saving} onClick={onClose}>
            {t("people.panel.timeOff.adjust.cancel")}
          </Button>
          <Button disabled={!canSave || comment.trim() === "" || saving} onClick={onSave}>
            {saveLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Why the server refused, worded for the one thing the admin can do about it. */
function refusalMessage(refusal: BalanceRefusal): string {
  if (refusal.__typename !== "InvalidInputError") {
    return t("people.panel.timeOff.adjust.balanceChanged");
  }
  return refusal.fields.some(({ field }) => field === "requestId")
    ? t("people.panel.timeOff.adjust.alreadySaved")
    : t("people.panel.timeOff.adjust.refused");
}
