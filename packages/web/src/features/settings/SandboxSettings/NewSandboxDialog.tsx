import { Info } from "@phosphor-icons/react";
import { type FormEvent, useState } from "react";
import { usePayloadMutation } from "@broccoli/web-sdk/data";
import {
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
  Input,
  Label,
  OptionCard,
} from "@broccoli/web-sdk/ui";

import {
  CreateSandboxDocument,
  SandboxSettingsDocument,
  type SandboxSlotReadout,
} from "@/__generated__/graphql";
import { t } from "@/i18n";

import { slotHost } from "./sandboxText";

/** The longest name the server takes. */
const NAME_MAX_LENGTH = 100;

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The release live runs, which the new sandbox runs. */
  release: string;
  peopleSlot: { url: string; readout: SandboxSlotReadout };
  onCreated: (sandboxId: string) => void;
};

/** Creates and starts a sandbox in the people slot, on demo data; possible only while the slot is free. */
export function NewSandboxDialog({ open, onOpenChange, release, peopleSlot, onCreated }: Props) {
  const [name, setName] = useState("");
  const [createSandbox, creation] = usePayloadMutation(CreateSandboxDocument, {
    refetch: [SandboxSettingsDocument],
  });
  const canCreate = peopleSlot.readout === "SLOT_FREE" && name.trim() !== "" && !creation.loading;

  const create = async (event: FormEvent) => {
    event.preventDefault();
    const created = await createSandbox({
      variables: { input: { name, startingData: "DEMO_DATA" } },
    }).catch(() => null);
    if (!created?.sandbox) return;
    clear();
    onCreated(created.sandbox.id);
  };

  // The dialog stays mounted under the list, so each opening starts empty.
  const clear = () => {
    setName("");
    creation.reset();
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (creation.loading) return;
        if (!nextOpen) clear();
        onOpenChange(nextOpen);
      }}
    >
      <DialogContent className="sm:max-w-[600px]" closeLabel={t("sandboxes.close")}>
        <form onSubmit={(event) => void create(event)} className="flex flex-col gap-5">
          <div className="flex flex-col gap-0.5">
            <DialogTitle>{t("sandboxes.dialog.title")}</DialogTitle>
            <DialogDescription>{t("sandboxes.dialog.description")}</DialogDescription>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="sandbox-name">{t("sandboxes.dialog.name")}</Label>
            <Input
              id="sandbox-name"
              value={name}
              maxLength={NAME_MAX_LENGTH}
              onChange={(event) => setName(event.target.value)}
            />
          </div>
          <fieldset className="flex flex-col gap-2">
            <legend className="pb-1.5 text-sm font-medium">{t("sandboxes.dialog.build")}</legend>
            <p className="text-sm text-muted-foreground">
              {t("sandboxes.dialog.buildSentence", { release })}
            </p>
          </fieldset>
          <fieldset className="flex flex-col gap-2">
            <legend className="pb-1.5 text-sm font-medium">
              {t("sandboxes.dialog.startingData")}
            </legend>
            <div className="grid gap-2 sm:grid-cols-2">
              <OptionCard
                name="sandbox-starting-data"
                value="DEMO_DATA"
                selected="DEMO_DATA"
                onSelect={() => {}}
                title={t("sandboxes.dialog.demoData")}
                hint={t("sandboxes.dialog.demoDataBody")}
              />
            </div>
          </fieldset>
          <p className="flex items-start gap-2.5 rounded-lg bg-muted px-3 py-2.5 text-sm">
            <Info aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
            <span>
              <SlotNote host={slotHost(peopleSlot.url)} />{" "}
              {t(`sandboxes.readout.${peopleSlot.readout}`)} {t("sandboxes.dialog.signedIn")}
            </span>
          </p>
          {creation.payloadError && (
            <p role="alert" className="text-sm text-destructive">
              {creation.payloadError.message}
            </p>
          )}
          {creation.error && !creation.payloadError && (
            <p role="alert" className="text-sm text-destructive">
              {t("sandboxes.actionFailed")}
            </p>
          )}
          <DialogFooter className="items-center sm:justify-between">
            <p className="max-w-[300px] text-[12.5px] text-muted-foreground">
              {t("sandboxes.dialog.footer")}
            </p>
            <div className="flex gap-2">
              <DialogClose render={<Button type="button" variant="outline" />}>
                {t("sandboxes.dialog.cancel")}
              </DialogClose>
              <Button type="submit" disabled={!canCreate}>
                {t("sandboxes.dialog.create")}
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** "Runs in the **people slot** at hr.example.com:8081." */
function SlotNote({ host }: { host: string }) {
  const slot = t("sandboxes.dialog.peopleSlot");
  const [before, after] = t("sandboxes.dialog.slotNote", { host }).split(slot);
  return (
    <>
      {before}
      <b className="font-medium">{slot}</b>
      {after}
    </>
  );
}
