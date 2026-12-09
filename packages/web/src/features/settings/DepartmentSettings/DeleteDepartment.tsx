import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { useCache, usePayloadMutation } from "@getbroccoli/web-sdk/data";
import { Button } from "@getbroccoli/web-sdk/ui";

import { DeleteDepartmentDocument } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { forgetDepartment } from "../cache";

type Props = {
  department: { id: string; name: string; peopleCount: number };
  disabled: boolean;
  onDeleted: () => void;
};

/** Deletes a department nobody is in; with people in it, says why it can't. */
export function DeleteDepartment({ department, disabled, onDeleted }: Props) {
  const [deleteDepartment, deletion] = usePayloadMutation(DeleteDepartmentDocument);
  const cache = useCache();
  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  if (department.peopleCount > 0) {
    return (
      <p className="text-[13px] text-muted-foreground">{t("settings.departments.deleteBlocked")}</p>
    );
  }

  const remove = async () => {
    try {
      await deleteDepartment({ variables: { input: { id: department.id } } });
      toast(t("settings.departments.deleted", { name: department.name }));
      if (mounted.current) onDeleted();
      forgetDepartment(cache, department.id);
    } catch {
      // The refusal shows next to the button.
    }
  };

  return (
    <div className="flex flex-col items-start gap-1">
      <Button
        type="button"
        variant="ghost"
        className="text-destructive hover:text-destructive"
        disabled={disabled || deletion.loading}
        onClick={() => void remove()}
      >
        {t("settings.departments.delete")}
      </Button>
      {(deletion.payloadError || deletion.error) && (
        <p role="alert" className="text-sm text-destructive">
          {t(
            deletion.payloadError?.__typename === "ConflictError"
              ? "settings.departments.inUse"
              : "settings.departments.failed",
          )}
        </p>
      )}
    </div>
  );
}
