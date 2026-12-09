import { Info } from "@phosphor-icons/react";
import { type FormEvent, useState } from "react";
import { usePayloadMutation } from "@broccoli/web-sdk/data";
import {
  Button,
  Checkbox,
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
  type SandboxSettingsQuery,
  type SandboxSlotReadout,
  type StartingData,
} from "@/__generated__/graphql";
import { t } from "@/i18n";

import { BoldPart } from "./BoldPart";
import { lastUsedText, slotHost } from "./sandboxText";

/** The longest name the server takes. */
const NAME_MAX_LENGTH = 100;
/** The starting-data choices a new sandbox offers, in the order they are shown. */
const STARTING_DATA_CHOICES = [
  "DEMO_DATA",
  "LIVE_SETTINGS_WITH_DEMO_PEOPLE",
] as const satisfies readonly StartingData[];

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The release live runs, which the new sandbox runs. */
  release: string;
  peopleSlot: { url: string; readout: SandboxSlotReadout };
  /** The module packages a build may add, newest first. */
  packages: SandboxSettingsQuery["sandboxes"]["packages"];
  onCreated: (sandboxId: string) => void;
};

/** Creates and starts a sandbox while the people slot is free. */
export function NewSandboxDialog({
  open,
  onOpenChange,
  release,
  peopleSlot,
  packages,
  onCreated,
}: Props) {
  const [name, setName] = useState("");
  const [startingData, setStartingData] =
    useState<(typeof STARTING_DATA_CHOICES)[number]>("DEMO_DATA");
  const [packageIds, setPackageIds] = useState<ReadonlySet<string>>(new Set());
  const [createSandbox, creation] = usePayloadMutation(CreateSandboxDocument, {
    refetch: [SandboxSettingsDocument],
  });
  const incompatibleBuild =
    startingData === "LIVE_SETTINGS_WITH_DEMO_PEOPLE" && packageIds.size > 0;
  const canCreate =
    peopleSlot.readout === "SLOT_FREE" &&
    name.trim() !== "" &&
    !creation.loading &&
    !incompatibleBuild;

  const create = async (event: FormEvent) => {
    event.preventDefault();
    if (!canCreate) return;
    const created = await createSandbox({
      variables: { input: { name, startingData, packageIds: [...packageIds] } },
    }).catch(() => null);
    if (!created?.sandbox) return;
    clear();
    onCreated(created.sandbox.id);
  };

  // The dialog stays mounted under the list, so each opening starts empty.
  const clear = () => {
    setName("");
    setStartingData("DEMO_DATA");
    setPackageIds(new Set());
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
      <DialogContent
        className="flex max-h-[calc(100dvh-2rem)] flex-col sm:max-w-[600px]"
        closeLabel={t("sandboxes.close")}
      >
        <form onSubmit={(event) => void create(event)} className="flex min-h-0 flex-col gap-5">
          <div className="flex flex-col gap-0.5">
            <DialogTitle>{t("sandboxes.dialog.title")}</DialogTitle>
            <DialogDescription>{t("sandboxes.dialog.description")}</DialogDescription>
          </div>
          <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto">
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
                {packages.length > 0
                  ? t("sandboxes.dialog.buildSentenceWithPackages", { release })
                  : t("sandboxes.dialog.buildSentence", { release })}
              </p>
              {packages.map((entry) => (
                <label key={entry.id} className="flex items-center gap-3 text-sm">
                  <Checkbox
                    checked={packageIds.has(entry.id)}
                    onCheckedChange={(checked) =>
                      setPackageIds(toggled(packageIds, entry.id, checked))
                    }
                  />
                  <span>
                    <span className="font-medium">
                      {entry.module} {entry.version}
                    </span>{" "}
                    <span className="text-muted-foreground">
                      {t("sandboxes.dialog.uploadedBy", {
                        who: t("sandboxes.panel.agentOf", { person: entry.submittedBy }),
                        when: lastUsedText(entry.submittedAt, new Date(), false).toLowerCase(),
                      })}
                    </span>
                  </span>
                </label>
              ))}
            </fieldset>
            <fieldset className="flex flex-col gap-2">
              <legend className="pb-1.5 text-sm font-medium">
                {t("sandboxes.dialog.startingData")}
              </legend>
              <div className="grid gap-2 sm:grid-cols-2">
                {STARTING_DATA_CHOICES.map((mode) => (
                  <OptionCard
                    key={mode}
                    name="sandbox-starting-data"
                    value={mode}
                    selected={startingData}
                    onSelect={() => setStartingData(mode)}
                    title={t(`sandboxes.startingData.${mode}`)}
                    hint={t(`sandboxes.dialog.startingDataHint.${mode}`)}
                  />
                ))}
              </div>
            </fieldset>
            {incompatibleBuild && (
              <p role="status" className="text-sm text-destructive">
                {t("sandboxes.dialog.incompatibleStartingData")}
              </p>
            )}
            <p className="flex items-start gap-2.5 rounded-lg bg-muted px-3 py-2.5 text-sm">
              <Info aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
              <span>
                <BoldPart
                  text={t("sandboxes.dialog.slotNote", { host: slotHost(peopleSlot.url) })}
                  bold={t("sandboxes.dialog.peopleSlot")}
                />{" "}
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
          </div>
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

function toggled(ids: ReadonlySet<string>, id: string, on: boolean): ReadonlySet<string> {
  const next = new Set(ids);
  if (on) next.add(id);
  else next.delete(id);
  return next;
}
