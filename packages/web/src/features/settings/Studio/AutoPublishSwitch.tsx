import { usePayloadMutation } from "@getbroccoli/web-sdk/data";
import { Switch } from "@getbroccoli/web-sdk/ui";
import { useState } from "react";

import { StudioSetAutoPublishDocument } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { rememberAutoPublish } from "./cache";
import { ConfirmDialog } from "./ConfirmDialog";
import { mutationFailureText } from "./mutationFailureText";

type Props = {
  /** The owner's name, whose agent the switch lets publish. */
  personName: string;
  autoPublish: boolean;
};

/** The Studio tab's auto-publish switch: turning it on asks first, turning it off does not. */
export function AutoPublishSwitch({ personName, autoPublish }: Props) {
  const [confirming, setConfirming] = useState(false);
  const [setAutoPublish, state] = usePayloadMutation(StudioSetAutoPublishDocument, {
    update: (cache, { data }) => {
      const answer = data?.sandboxes.setAutoPublish;
      if (answer?.autoPublish == null) return;
      rememberAutoPublish(cache, answer.autoPublish);
    },
  });
  const label = t("studio.autoPublish.label", {
    agent: t("studio.card.agentOf", { name: personName }),
  });
  const failure = mutationFailureText(state);

  const turnOn = async () => {
    const done = await setAutoPublish({ variables: { input: { on: true } } }).then(
      () => true,
      () => false,
    );
    if (done) setConfirming(false);
    return done;
  };
  const turnOff = () => {
    void setAutoPublish({ variables: { input: { on: false } } }).catch(() => undefined);
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <Switch
          checked={autoPublish}
          disabled={state.loading}
          aria-label={label}
          onCheckedChange={(on) => (on ? setConfirming(true) : turnOff())}
        />
        <span className="text-sm font-medium">{label}</span>
        <span className="text-sm text-muted-foreground">· {t("studio.autoPublish.note")}</span>
      </div>
      {failure && (
        <p role="alert" className="text-sm text-destructive wrap-anywhere">
          {failure}
        </p>
      )}
      <ConfirmDialog
        open={confirming}
        onOpenChange={(open) => !open && !state.loading && setConfirming(false)}
        title={t("studio.autoPublish.title")}
        description={t("studio.autoPublish.description")}
        confirmLabel={t("studio.autoPublish.confirm")}
        pending={state.loading}
        error={failure ?? undefined}
        onConfirm={turnOn}
      />
    </div>
  );
}
