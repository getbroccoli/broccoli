import { useState, type FormEvent } from "react";
import {
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
} from "@getbroccoli/web-sdk/ui";

import type { LabelColour, LabelDetailsFragment } from "@/__generated__/graphql";
import { LABEL_COLOURS, useCreateLabel, useUpdateLabel } from "@/features/labels";
import { t } from "@/i18n";

export function LabelDialog({
  label,
  onClose,
}: {
  label: LabelDetailsFragment | null;
  onClose: () => void;
}) {
  const [name, setName] = useState(label?.name ?? "");
  const [colour, setColour] = useState(label?.colour ?? "GREY");
  const [description, setDescription] = useState(label?.description ?? "");
  const [createLabel, creation] = useCreateLabel();
  const [updateLabel, updating] = useUpdateLabel();
  const saving = label ? updating : creation;
  const error = saving.payloadError?.message ?? (saving.error ? t("labels.saveFailed") : null);
  const save = async (event: FormEvent) => {
    event.preventDefault();
    const input = { name: name.trim(), colour, description: description.trim() || null };
    const saved = await (
      label
        ? updateLabel({ variables: { input: { ...input, id: label.id } } })
        : createLabel({ variables: { input } })
    ).catch(() => undefined);
    if (saved?.label) onClose();
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !saving.loading && onClose()}>
      <DialogContent closeLabel={t("labels.close")}>
        <form onSubmit={(event) => void save(event)} className="flex flex-col gap-5">
          <DialogHeader>
            <DialogTitle>{t(label ? "labels.editTitle" : "labels.new")}</DialogTitle>
          </DialogHeader>
          <div className="flex flex-col gap-2">
            <Label htmlFor="label-name">{t("labels.name")}</Label>
            <Input
              id="label-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              required
              maxLength={50}
              autoFocus
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="label-colour">{t("labels.colour")}</Label>
            <select
              id="label-colour"
              value={colour}
              onChange={(event) => setColour(event.target.value as LabelColour)}
              className="h-9 rounded-lg border border-input bg-background px-2 text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              {LABEL_COLOURS.map((option) => (
                <option key={option} value={option}>
                  {t(`labels.colour.${option}`)}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="label-description">{t("labels.description")}</Label>
            <textarea
              id="label-description"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              maxLength={300}
              rows={3}
              className="rounded-lg border border-input bg-background px-3 py-2 text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            />
          </div>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <DialogFooter>
            <DialogClose
              render={<Button type="button" variant="ghost" disabled={saving.loading} />}
            >
              {t("labels.cancel")}
            </DialogClose>
            <Button type="submit" disabled={!name.trim() || saving.loading}>
              {t("labels.save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
