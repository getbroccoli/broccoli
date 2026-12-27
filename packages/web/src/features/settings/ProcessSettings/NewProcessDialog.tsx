import { usePayloadMutation } from "@getbroccoli/web-sdk/data";
import {
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
} from "@getbroccoli/web-sdk/ui";
import { type FormEvent, useState } from "react";

import { CreateProcessDocument } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { NAME_MAX_LENGTH } from "./processDraft";

type Props = {
  onCreated: (processKey: string) => void;
  onClose: () => void;
};

export function NewProcessDialog({ onCreated, onClose }: Props) {
  const [name, setName] = useState("");
  const [create, creating] = usePayloadMutation(CreateProcessDocument);
  const save = async (event: FormEvent) => {
    event.preventDefault();
    const payload = await create({ variables: { input: { name } } }).catch(() => undefined);
    if (payload?.process) onCreated(payload.process.key);
  };
  const failure =
    creating.payloadError?.message ?? (creating.error && t("settings.processes.new.failed"));
  return (
    <Dialog open onOpenChange={(open) => !open && !creating.loading && onClose()}>
      <DialogContent closeLabel={t("settings.processes.new.close")}>
        <form onSubmit={(event) => void save(event)} className="flex flex-col gap-5">
          <DialogHeader>
            <DialogTitle>{t("settings.processes.new")}</DialogTitle>
            <DialogDescription>{t("settings.processes.new.hint")}</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2">
            <Label htmlFor="new-process-name">{t("settings.processes.new.name")}</Label>
            <Input
              id="new-process-name"
              value={name}
              maxLength={NAME_MAX_LENGTH}
              placeholder={t("settings.processes.new.placeholder")}
              onChange={(event) => setName(event.target.value)}
              required
              autoFocus
            />
          </div>
          {failure && (
            <p role="alert" className="text-sm text-destructive">
              {failure}
            </p>
          )}
          <DialogFooter>
            <DialogClose
              render={<Button type="button" variant="ghost" disabled={creating.loading} />}
            >
              {t("settings.processes.new.cancel")}
            </DialogClose>
            <Button type="submit" disabled={creating.loading || !name.trim()}>
              {t("settings.processes.new.create")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
