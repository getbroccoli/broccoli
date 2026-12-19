import { LABEL_SHEET, labelSlots, slotBox } from "../labelSheet";
import type { AssetLabel } from "../labels";

import { QrMark } from "./QrMark";

export interface SheetProps {
  labels: readonly AssetLabel[];
  startAt: number;
  company: string;
  showCompany: boolean;
  showModel: boolean;
}

/** The A4 sheets for these labels, each place empty or holding one label. */
export function LabelSheets({ labels, startAt, company, showCompany, showModel }: SheetProps) {
  const sheets = labelSlots(labels.length, startAt, LABEL_SHEET.perSheet);
  return sheets.map((slots, sheet) => (
    <section key={sheet} className="labels-sheet">
      {slots.map((labelIndex, slot) => (
        <div key={slot} className="labels-slot" style={slotBox(slot)}>
          {labelIndex !== null && (
            <LabelMark
              label={labels[labelIndex]!}
              company={company}
              showCompany={showCompany}
              showModel={showModel}
            />
          )}
        </div>
      ))}
    </section>
  ));
}

function LabelMark({
  label,
  company,
  showCompany,
  showModel,
}: {
  label: AssetLabel;
  company: string;
  showCompany: boolean;
  showModel: boolean;
}) {
  return (
    <div className="labels-mark">
      <QrMark value={label.address} />
      <div className="labels-copy">
        {showCompany && company !== "" && <p className="labels-company">{company}</p>}
        {showModel && <p className="labels-model">{label.model}</p>}
        <p className="labels-tag">{label.tag}</p>
      </div>
    </div>
  );
}
