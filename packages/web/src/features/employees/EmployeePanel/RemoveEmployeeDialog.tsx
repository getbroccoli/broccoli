// eslint-disable-next-line @typescript-eslint/no-restricted-imports -- A removal reads the open queries again, not just the cache.
import { useApolloClient } from "@apollo/client/react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { usePayloadMutation } from "@getbroccoli/web-sdk/data";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  Input,
} from "@getbroccoli/web-sdk/ui";

import { DeleteEmployeeDocument } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { addEmployeeHistoryLines, forgetEmployee } from "../cache";
import { personRemovalParts } from "./moduleParts";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  employee: { id: string; firstName: string; lastName: string };
  /** Runs once the employee is removed while their panel is still open, such as closing it. */
  onRemoved: () => void;
};

/** Confirms removing an employee, with modules' warnings and an optional reason. No undo. */
export function RemoveEmployeeDialog({ open, onOpenChange, employee, onRemoved }: Props) {
  const [reason, setReason] = useState("");
  const [deleteEmployee, { loading, error, payloadError, reset }] = usePayloadMutation(
    DeleteEmployeeDocument,
    {
      update: (cache, { data }) =>
        addEmployeeHistoryLines(cache, data?.employees.delete.reportHistoryLines ?? []),
    },
  );
  const removalParts = personRemovalParts.useParts();
  const failed = Boolean(error || payloadError);
  const client = useApolloClient();
  // The panel may close while a removal is pending, such as on browser Back.
  const mounted = useRef(false);
  const fullName = `${employee.firstName} ${employee.lastName}`;

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const remove = async () => {
    const changeReason = reason.trim();
    try {
      await deleteEmployee({
        variables: { input: { id: employee.id, ...(changeReason && { changeReason }) } },
      });
    } catch {
      return;
    }
    toast(t("people.panel.remove.done", { name: fullName }));
    if (mounted.current) onRemoved();
    void forgetEmployee(client, employee.id);
  };

  return (
    <AlertDialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (loading) return;
        if (!nextOpen) {
          setReason("");
          reset();
        }
        onOpenChange(nextOpen);
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t("people.panel.remove.title", { name: fullName })}</AlertDialogTitle>
          <AlertDialogDescription>
            {t("people.panel.remove.detail", { firstName: employee.firstName })}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {removalParts.map((Warning, index) => (
          // The parts are fixed for the page's life, so an index names one.
          <Warning key={index} employee={{ id: employee.id, firstName: employee.firstName }} />
        ))}
        <Input
          value={reason}
          maxLength={500}
          aria-label={t("people.panel.remove.reason")}
          placeholder={t("people.panel.remove.reason")}
          onChange={(event) => setReason(event.target.value)}
        />
        {failed && (
          <p role="alert" className="text-sm text-destructive">
            {payloadError?.message ?? t("people.panel.remove.failed")}
          </p>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={loading}>
            {t("people.panel.remove.cancel")}
          </AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={loading}
            focusableWhenDisabled
            onClick={() => void remove()}
          >
            {loading ? t("people.panel.remove.pending") : t("people.panel.remove.confirm")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
