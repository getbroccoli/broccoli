import { useState } from "react";
import { Button, Popover, PopoverContent, PopoverTrigger } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";
import { useIdentityChange } from "@/lib/useIdentityChange";

import { DemoReviewChoices } from "./DemoReviewChoices";
import { chooseReviewPerson, ReviewRequestError, SANDBOX_SESSION_CHANNEL } from "./reviewApi";

type Props = { ownerId: string; currentUserId: string; profileKey: string };

export function DemoReviewPicker({ ownerId, currentUserId, profileKey }: Props) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<"FAILED" | "REOPEN" | null>(null);
  const { change, pending } = useIdentityChange(
    async (targetUserId: string) => {
      setError(null);
      try {
        return (
          (await chooseReviewPerson("/api/sandbox-review/switch", { targetUserId })).status === 204
        );
      } catch (failure) {
        setError(
          failure instanceof ReviewRequestError && failure.status === 409 ? "FAILED" : "REOPEN",
        );
        return false;
      }
    },
    SANDBOX_SESSION_CHANNEL,
    true,
  );

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={<Button type="button" size="sm" variant="default" className="h-7" />}>
        {t("sandbox.review.choose")}
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="w-85 max-w-[calc(100vw-1rem)] p-2"
        aria-label={t("sandbox.review.choose")}
      >
        {open && (
          <DemoReviewChoices
            ownerId={ownerId}
            currentUserId={currentUserId}
            profileKey={profileKey}
            pending={pending}
            error={error}
            onPick={(id) => {
              if (!pending && error !== "REOPEN") change(id);
            }}
          />
        )}
      </PopoverContent>
    </Popover>
  );
}
