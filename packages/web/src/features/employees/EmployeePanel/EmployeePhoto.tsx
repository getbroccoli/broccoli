import { Camera, CircleNotch } from "@phosphor-icons/react";
import { useCallback, useRef, useState } from "react";
import { toast } from "sonner";
import { useCache, usePayloadMutation } from "@getbroccoli/web-sdk/data";
import { Avatar } from "@getbroccoli/web-sdk/people";
import {
  cn,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@getbroccoli/web-sdk/ui";

import {
  type EmployeePanel_EmployeeFragment,
  RemoveEmployeeAvatarDocument,
} from "@/__generated__/graphql";
import { addHistoryLine } from "@/features/records";
import { t } from "@/i18n";

import { rememberAvatar } from "../cache";
import { uploadAvatar } from "./avatarApi";

type Props = { employee: EmployeePanel_EmployeeFragment };

/** A person's photo; whoever may change it adds, replaces or removes it here, saved at once. */
export function EmployeePhoto({ employee }: Props) {
  const fileInput = useRef<HTMLInputElement>(null);
  const returnFocus = useRef(false);
  // Adding the first photo or removing it swaps the button, so the new one takes the focus.
  const focusSwapped = useCallback((button: HTMLButtonElement | null) => {
    if (button && returnFocus.current) button.focus();
    if (button) returnFocus.current = false;
  }, []);
  const cache = useCache();
  const [uploading, setUploading] = useState(false);
  const [removeAvatar, { loading: removing }] = usePayloadMutation(RemoveEmployeeAvatarDocument, {
    update: (cache, { data }) => {
      returnFocus.current = true;
      const line = data?.employees.removeAvatar.historyLine;
      if (line) addHistoryLine(cache, { recordType: "EMPLOYEE", recordId: employee.id, line });
    },
  });
  const avatar = (
    <Avatar
      url={employee.avatarUrl ?? null}
      firstName={employee.firstName}
      lastName={employee.lastName}
      className="size-14 text-lg"
    />
  );
  if (!employee.access.editableFields.includes("avatar")) return avatar;

  const upload = async (file: File) => {
    setUploading(true);
    const result = await uploadAvatar(employee.id, file);
    setUploading(false);
    if ("failure" in result) toast.error(t(result.failure));
    else {
      returnFocus.current = !employee.avatarUrl;
      rememberAvatar(cache, employee.id, result.avatarUrl);
    }
  };
  const remove = () =>
    removeAvatar({ variables: { input: { id: employee.id } } }).catch(() =>
      toast.error(t("people.photo.removeFailed")),
    );

  const busy = uploading || removing;
  const Badge = busy ? CircleNotch : Camera;
  const button = {
    type: "button",
    ref: focusSwapped,
    "aria-disabled": busy,
    "aria-busy": busy,
    "aria-label": t(employee.avatarUrl ? "people.photo.change" : "people.photo.add"),
    className:
      "relative shrink-0 cursor-pointer rounded-full outline-none focus-visible:ring-3 focus-visible:ring-ring/50 aria-disabled:cursor-not-allowed",
    children: (
      <>
        {avatar}
        <span className="absolute -right-1 -bottom-1 flex size-6 items-center justify-center rounded-full border border-border bg-card text-foreground shadow-sm">
          <Badge size={14} aria-hidden className={cn(busy && "motion-safe:animate-spin")} />
        </span>
      </>
    ),
  } as const;
  const chooseFile = () => fileInput.current?.click();

  return (
    <>
      {employee.avatarUrl ? (
        <DropdownMenu>
          <DropdownMenuTrigger render={<button {...button} />} />
          <DropdownMenuContent align="start" className="w-auto">
            <DropdownMenuItem disabled={busy} onClick={chooseFile}>
              {t("people.photo.change")}
            </DropdownMenuItem>
            <DropdownMenuItem variant="destructive" disabled={busy} onClick={() => void remove()}>
              {t("people.photo.remove")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      ) : (
        <button {...button} onClick={busy ? undefined : chooseFile} />
      )}
      <input
        ref={fileInput}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        tabIndex={-1}
        onChange={(event) => {
          const file = event.target.files?.[0];
          // Cleared so choosing the same file again still triggers a change.
          event.target.value = "";
          if (file) void upload(file);
        }}
      />
    </>
  );
}
