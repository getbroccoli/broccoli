import { Input, Label } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

import { TEXTAREA_CLASS } from "../fields";
import { DESCRIPTION_MAX_LENGTH, NAME_MAX_LENGTH, type ProcessDraft } from "../processDraft";

type Props = {
  draft: ProcessDraft;
  onChange: (draft: ProcessDraft) => void;
};

export function DetailsPanel({ draft, onChange }: Props) {
  return (
    <>
      <div className="flex flex-col gap-2">
        <Label htmlFor="process-name">{t("processBuilder.name")}</Label>
        <Input
          id="process-name"
          value={draft.name}
          maxLength={NAME_MAX_LENGTH}
          onChange={(event) => onChange({ ...draft, name: event.target.value })}
        />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="process-description">{t("processBuilder.description")}</Label>
        <textarea
          id="process-description"
          rows={3}
          value={draft.description}
          maxLength={DESCRIPTION_MAX_LENGTH}
          aria-describedby="process-description-hint"
          onChange={(event) => onChange({ ...draft, description: event.target.value })}
          className={TEXTAREA_CLASS}
        />
        <p id="process-description-hint" className="text-[13px] text-muted-foreground">
          {t("processBuilder.description.hint")}
        </p>
      </div>
    </>
  );
}
