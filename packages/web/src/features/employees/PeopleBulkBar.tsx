import { BulkBar, Button } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

import { GivePermissionsButton } from "./GivePermissionsButton";
import { SetManagersButton } from "./SetManagersButton";

type Props = {
  employeeIds: string[];
  canInvite: boolean;
  canGivePermissions: boolean;
  onChangeTerms: () => void;
  onInvite: () => void;
  /** Runs after an action or Clear, to end the selection. */
  onDone: () => void;
};

/** The bar shown while people are selected: what an admin may do with all of them. */
export function PeopleBulkBar({
  employeeIds,
  canInvite,
  canGivePermissions,
  onChangeTerms,
  onInvite,
  onDone,
}: Props) {
  return (
    <BulkBar
      count={employeeIds.length}
      actions={
        <>
          <Button size="sm" variant="outline" onClick={onChangeTerms}>
            {t("changeTerms.bulk.button")}
          </Button>
          <SetManagersButton employeeIds={employeeIds} onSet={onDone} />
          {canGivePermissions && (
            <GivePermissionsButton employeeIds={employeeIds} onGiven={onDone} />
          )}
          {canInvite && (
            <Button size="sm" onClick={onInvite}>
              {t("invites.bulk.invite")}
            </Button>
          )}
        </>
      }
      onClear={onDone}
    />
  );
}
