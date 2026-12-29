import { useState } from "react";
import { Input, Label } from "@getbroccoli/web-sdk/ui";

import { committedStart, LABEL_SHEET, startEntry } from "../labelSheet";
import { t } from "../i18n";
import { Select } from "../Select";

import { Line } from "./Line";

const SHEET_ID = "a4-21";

type Props = {
  startAt: number;
  showCompany: boolean;
  showModel: boolean;
  onStart: (startAt: number) => void;
  onCompany: (shown: boolean) => void;
  onModel: (shown: boolean) => void;
};

/** The sheet, where to start, and which lines a label shows. */
export function LabelOptions({
  startAt,
  showCompany,
  showModel,
  onStart,
  onCompany,
  onModel,
}: Props) {
  const [text, setText] = useState(String(startAt));
  return (
    <aside className="flex w-full shrink-0 flex-col gap-5 lg:w-72">
      <label className="flex flex-col gap-1.5 text-sm font-medium" htmlFor="labels-sheet">
        {t("labels.sheet")}
        <Select id="labels-sheet" value={SHEET_ID} onChange={() => undefined}>
          <option value={SHEET_ID}>{t("labels.sheet.a4")}</option>
        </Select>
      </label>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="labels-start">{t("labels.start")}</Label>
        <Input
          id="labels-start"
          type="number"
          min={1}
          max={LABEL_SHEET.perSheet}
          value={text}
          onChange={(event) => {
            const entry = startEntry(event.target.value);
            setText(entry.text);
            onStart(entry.startAt);
          }}
          onBlur={() => setText(committedStart(text))}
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
