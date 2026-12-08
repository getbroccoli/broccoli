import { useState } from "react";
import { toast } from "sonner";
import { PayloadFailure, usePayloadMutation } from "@broccoli/web-sdk/data";
import { Button, Popover, PopoverContent, PopoverTrigger } from "@broccoli/web-sdk/ui";

import {
  ChangePermissionProfilesDocument,
  type ChangePermissionProfilesMutation,
} from "@/__generated__/graphql";
import { AssignableProfileChoices } from "@/features/invites";
import { t } from "@/i18n";

import { addEmployeeHistoryLines, forgetProfileAssignments } from "./cache";
import { givePermissionsText } from "./givePermissionsText";

type Props = {
  employeeIds: string[];
  /** Called once the profiles are given, to clear the selection. */
  onGiven: () => void;
};

/** The bulk bar's Give permissions: ticks profiles to add to everyone selected. */
export function GivePermissionsButton({ employeeIds, onGiven }: Props) {
  const [open, setOpen] = useState(false);
  const [profiles, setProfiles] = useState<string[]>([]);
  const [give, { loading }] = usePayloadMutation(ChangePermissionProfilesDocument, {
    update: (cache, { data }, { variables }) => {
      const changed = data?.employees.changePermissionProfiles;
      if (!changed?.historyLines?.length || changed.error) return;
      addEmployeeHistoryLines(cache, changed.historyLines);
      forgetProfileAssignments(cache, variables.input.give?.map(String) ?? []);
    },
  });

  const apply = () => {
    give({ variables: { input: { employeeIds, give: profiles } } }).then(
      (payload) => {
        setOpen(false);
        setProfiles([]);
        onGiven();
        toast(
          givePermissionsText({
            selected: employeeIds.length,
            historyLines: payload.historyLines ?? [],
            skipped: payload.skipped ?? [],
          }),
        );
      },
      (failure: unknown) => toast.error(giveFailure(failure)),
    );
  };

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setProfiles([]);
      }}
    >
      <PopoverTrigger render={<Button size="sm" variant="outline" disabled={loading} />}>
        {t("people.bulk.givePermissions")}
      </PopoverTrigger>
      <PopoverContent align="end" className="max-w-[calc(100vw-1rem)]">
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-medium">{t("people.bulk.permissions")}</legend>
          <AssignableProfileChoices profiles={profiles} onProfilesChange={setProfiles} />
        </fieldset>
        <div className="flex justify-end gap-2">
          <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>
            {t("people.bulk.cancel")}
          </Button>
          <Button size="sm" disabled={loading || profiles.length === 0} onClick={apply}>
            {t("people.bulk.apply")}
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

type ChangePayload = ChangePermissionProfilesMutation["employees"]["changePermissionProfiles"];

/** The message for a refused give: the one code the person can act on, else the fallback. */
function giveFailure(failure: unknown): string {
  const refused =
    failure instanceof PayloadFailure ? (failure.payloadError as ChangePayload["error"]) : null;
  const code = refused?.__typename === "InvalidInputError" ? refused.fields[0]?.code : undefined;
  return code === "not_assignable" ? t("people.bulk.notAssignable") : t("people.bulk.giveFailed");
}
