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
  type SandboxSlot,
  type StartingData,
} from "@/__generated__/graphql";
import { t } from "@/i18n";

import { BoldPart } from "./BoldPart";
import { lastUsedText, slotHost } from "./sandboxText";
import { useRetryWhile } from "./useRetryWhile";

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
  peopleSlots: SandboxSettingsQuery["sandboxes"]["slots"];
  /** The module packages a build may add, newest first. */
  packages: SandboxSettingsQuery["sandboxes"]["packages"];
  onCreated: (sandboxId: string) => void;
};

/** Creates and starts a sandbox while the people slot is free. */
const RETRY_MS = 5000;

export function NewSandboxDialog({
  open,
  onOpenChange,
  release,
  peopleSlots,
  packages,
  onCreated,
}: Props) {
  const [name, setName] = useState("");
  const [selectedSlot, setSelectedSlot] = useState<SandboxSlot>();
  const [startingData, setStartingData] =
    useState<(typeof STARTING_DATA_CHOICES)[number]>("DEMO_DATA");
  const [packageIds, setPackageIds] = useState<ReadonlySet<string>>(new Set());
  const [createSandbox, creation] = usePayloadMutation(CreateSandboxDocument, {
    refetch: [SandboxSettingsDocument],
  });
  const peopleSlot = peopleSlots.find(({ slot }) => slot === selectedSlot) ?? peopleSlots[0]!;
  const incompatibleBuild =
    startingData === "LIVE_SETTINGS_WITH_DEMO_PEOPLE" && packageIds.size > 0;
  const preparable =
    peopleSlot.readout === "SLOT_PREPARED_ON_FIRST_SANDBOX" ||
    peopleSlot.readout === "SLOT_BEING_PREPARED";
  // Set once the installation is making its place to run: the dialog asks again until it has it.
  const [preparing, setPreparing] = useState(false);
  const canCreate =
    (peopleSlot.readout === "SLOT_FREE" || preparable) &&
    name.trim() !== "" &&
    !creation.loading &&
    !incompatibleBuild;

  // The dialog stays mounted under the list, so each opening starts empty.
  const clear = () => {
    setName("");
    setSelectedSlot(undefined);
    setStartingData("DEMO_DATA");
    setPackageIds(new Set());
    setPreparing(false);
    creation.reset();
  };

  const createNow = async () => {
    if (!canCreate) return;
    const created = await createSandbox({
      variables: {
        input: { name, slot: peopleSlot.slot, startingData, packageIds: [...packageIds] },
      },
    }).catch(() => null);
    if (!created?.sandbox) {
      if (preparable) setPreparing(true);
      return;
    }
    clear();
    onCreated(created.sandbox.id);
  };
  const create = (event: FormEvent) => {
    event.preventDefault();
    void createNow();
  };
  useRetryWhile(preparing && open, RETRY_MS, () => void createNow());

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
        <form onSubmit={create} className="flex min-h-0 flex-col gap-5">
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
            {peopleSlots.length > 1 && (
              <PeopleSlotChoices
                slots={peopleSlots}
                selected={peopleSlot.slot}
                onSelect={setSelectedSlot}
              />
            )}
            <fieldset className="flex flex-col gap-2">
              <legend className="pb-1.5 text-sm font-medium">{t("sandboxes.dialog.build")}</legend>
              <p className="text-sm text-muted-foreground">
                {packages.length > 0
                  ? t("sandboxes.dialog.buildSentenceWithPackages", { release })
                  : t("sandboxes.dialog.buildSentence", { release })}
              </p>
              {packages.map((entry) => (
                <label
                  key={entry.id}
                  className="flex items-center gap-3 rounded-xl border border-border px-4 py-3 text-sm"
                >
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
                <SlotAvailability slot={peopleSlot} showStatus={peopleSlots.length === 1} />
              </span>
            </p>
            <CreationStatus preparing={preparing} creation={creation} />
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

type CreationStatusProps = {
  preparing: boolean;
  creation: { payloadError?: { message: string } | null; error?: unknown };
};

function CreationStatus({ preparing, creation }: CreationStatusProps) {
  if (preparing) {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        {t("sandboxes.dialog.preparing")}
      </p>
    );
  }
  if (creation.payloadError) {
    return (
      <p role="alert" className="text-sm text-destructive">
        {creation.payloadError.message}
      </p>
    );
  }
  if (!creation.error) return null;
  return (
    <p role="alert" className="text-sm text-destructive">
      {t("sandboxes.actionFailed")}
    </p>
  );
}

type SlotAvailabilityProps = {
  slot: Props["peopleSlots"][number];
  showStatus: boolean;
};

function SlotAvailability({ slot, showStatus }: SlotAvailabilityProps) {
  if (slot.readout === "SLOT_NOT_SET_UP") return t("sandboxes.readout.SLOT_NOT_SET_UP");
  if (slot.readout === "SLOT_PREPARED_ON_FIRST_SANDBOX" || slot.readout === "SLOT_BEING_PREPARED") {
    return t("sandboxes.readout.SLOT_PREPARED_ON_FIRST_SANDBOX");
  }
  return (
    <>
      {slot.slot === "PEOPLE" ? (
        <BoldPart
          text={t("sandboxes.dialog.slotNote", { host: slotHost(slot.url) })}
          bold={t("sandboxes.dialog.peopleSlot")}
        />
      ) : (
        t("sandboxes.dialog.secondPeopleSlotNote", { host: slotHost(slot.url) })
      )}{" "}
      {showStatus && t(`sandboxes.readout.${slot.readout}`)} {t("sandboxes.dialog.signedIn")}
    </>
  );
}

type PeopleSlotChoicesProps = {
  slots: Props["peopleSlots"];
  selected: SandboxSlot;
  onSelect: (slot: SandboxSlot) => void;
};

function PeopleSlotChoices({ slots, selected, onSelect }: PeopleSlotChoicesProps) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="pb-1.5 text-sm font-medium">{t("sandboxes.dialog.slot")}</legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {slots.map(({ slot, readout }) => (
          <OptionCard
            key={slot}
            name="sandbox-slot"
            value={slot}
            selected={selected}
            onSelect={() => onSelect(slot)}
            title={t(`sandboxes.slot.${slot}`)}
            hint={t(`sandboxes.readout.${readout}`)}
          />
        ))}
      </div>
    </fieldset>
  );
}

function toggled(ids: ReadonlySet<string>, id: string, on: boolean): ReadonlySet<string> {
  const next = new Set(ids);
  if (on) next.add(id);
  else next.delete(id);
  return next;
}
