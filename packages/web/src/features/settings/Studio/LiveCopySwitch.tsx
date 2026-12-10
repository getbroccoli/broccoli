import { usePayloadMutation } from "@getbroccoli/web-sdk/data";
import { Switch } from "@getbroccoli/web-sdk/ui";
import { useState } from "react";

import { StudioDocument, StudioSetPreviewLiveCopyDocument } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { ConfirmDialog } from "./ConfirmDialog";
import { mutationFailureText } from "./mutationFailureText";

type Props = {
  /** Whether every fresh preview starts from a copy of live's records. */
  liveCopy: boolean;
};

/**
 * The Studio tab's live copy switch: turning it on asks first, because previews then hold real people.
 * Turning it off deletes every copy and restarts a running preview, which only Studio's own read shows.
 */
export function LiveCopySwitch({ liveCopy }: Props) {
  const [confirming, setConfirming] = useState(false);
  const [setLiveCopy, state] = usePayloadMutation(StudioSetPreviewLiveCopyDocument, {
    refetch: [StudioDocument],
  });
  const label = t("studio.liveCopy.label");
  const failure = mutationFailureText(state);

  const turnOn = () =>
    setLiveCopy({ variables: { input: { on: true } } }).then(
      () => true,
      () => false,
    );
  const turnOff = () => {
    void setLiveCopy({ variables: { input: { on: false } } }).catch(() => undefined);
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <Switch
          checked={liveCopy}
          disabled={state.loading}
          aria-label={label}
          onCheckedChange={(on) => (on ? setConfirming(true) : turnOff())}
        />
        <span className="text-sm font-medium">{label}</span>
      </div>
      {failure && (
        <p role="alert" className="text-sm text-destructive wrap-anywhere">
          {failure}
        </p>
      )}
      <ConfirmDialog
        open={confirming}
        onOpenChange={(open) => !open && !state.loading && setConfirming(false)}
        title={t("studio.liveCopy.title")}
        description={t("studio.liveCopy.description")}
        confirmLabel={t("studio.liveCopy.confirm")}
        pending={state.loading}
        error={failure ?? undefined}
        onConfirm={turnOn}
      />
    </div>
  );
}
