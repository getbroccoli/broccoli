import type { AssetLabel } from "../labels";
import { LABEL_SHEET, labelSlots, slotBox } from "../labelSheet";

import { LabelMark } from "./LabelMark";

export type SheetProps = {
  labels: readonly AssetLabel[];
  startAt: number;
  company: string;
  showCompany: boolean;
  showModel: boolean;
};

type Props = SheetProps;

/** The A4 sheets for these labels, each place empty or holding one label. */
export function LabelSheets({ labels, startAt, company, showCompany, showModel }: Props) {
  const sheets = labelSlots(labels.length, startAt, LABEL_SHEET.perSheet);
  return sheets.map((slots, sheet) => (
    <section key={sheet} className="labels-sheet">
      {slots.map((labelIndex, slot) => {
        const label = labelIndex === null ? undefined : labels[labelIndex];
        return (
          <div key={slot} className="labels-slot" style={slotBox(slot)}>
            {label && (
              <LabelMark
                label={label}
                company={company}
                showCompany={showCompany}
                showModel={showModel}
              />
            )}
          </div>
        );
      })}
    </section>
  ));
}
