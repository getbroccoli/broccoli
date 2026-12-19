import { Checkbox, Input, Label } from "@getbroccoli/web-sdk/ui";

import { LABEL_SHEET, sheetStart } from "../labelSheet";
import { t } from "../i18n";

const SHEET_ID = "a4-21";

const SELECT_CLASS =
  "h-8 w-full min-w-0 rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

interface Props {
  startAt: number;
  showCompany: boolean;
  showModel: boolean;
  onStart: (startAt: number) => void;
  onCompany: (shown: boolean) => void;
  onModel: (shown: boolean) => void;
}

/** The sheet, where to start, and which lines a label shows. */
export function LabelOptions({
  startAt,
  showCompany,
  showModel,
  onStart,
  onCompany,
  onModel,
}: Props) {
  return (
    <aside className="flex w-full shrink-0 flex-col gap-5 lg:w-72">
      <label className="flex flex-col gap-1.5 text-sm font-medium" htmlFor="labels-sheet">
        {t("labels.sheet")}
        <select
          id="labels-sheet"
          className={SELECT_CLASS}
          value={SHEET_ID}
          onChange={() => undefined}
        >
          <option value={SHEET_ID}>{t("labels.sheet.a4")}</option>
        </select>
      </label>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="labels-start">{t("labels.start")}</Label>
        <Input
          id="labels-start"
          type="number"
          min={1}
          max={LABEL_SHEET.perSheet}
          value={startAt}
          onChange={(event) => onStart(readStart(event.target.value))}
        />
        <p className="text-sm font-normal text-muted-foreground">{t("labels.startHint")}</p>
      </div>
      <div className="flex flex-col gap-3">
        <Line checked={showCompany} onChange={onCompany} label={t("labels.showCompany")} />
        <Line checked={showModel} onChange={onModel} label={t("labels.showModel")} />
      </div>
      <p className="text-sm text-muted-foreground">{t("labels.note")}</p>
    </aside>
  );
}

function Line({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (shown: boolean) => void;
  label: string;
}) {
  return (
    <Label className="font-normal">
      <Checkbox checked={checked} onCheckedChange={(value) => onChange(value === true)} />
      {label}
    </Label>
  );
}

/** An empty field keeps the first place; any other number is clamped onto the sheet. */
function readStart(raw: string): number {
  return raw.trim() === "" ? 1 : sheetStart(Number(raw));
}
