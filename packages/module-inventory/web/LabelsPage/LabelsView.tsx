import { useState } from "react";

import type { AssetLabel } from "../labels";

import { LabelOptions } from "./LabelOptions";
import { LabelPreview } from "./LabelPreview";
import { LabelSheets, type SheetProps } from "./LabelSheets";
import { LabelsHeader } from "./LabelsHeader";
import { PrintPortal } from "./PrintPortal";

type Props = { labels: AssetLabel[]; company: string };

/** The print page once the assets have loaded. */
export function LabelsView({ labels, company }: Props) {
  const [startAt, setStartAt] = useState(1);
  const [showCompany, setShowCompany] = useState(true);
  const [showModel, setShowModel] = useState(true);
  const sheets: SheetProps = { labels, startAt, company, showCompany, showModel };
  return (
    <>
      <LabelsHeader count={labels.length} />
      <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
        <LabelPreview {...sheets} />
        <LabelOptions
          startAt={startAt}
          showCompany={showCompany}
          showModel={showModel}
          onStart={setStartAt}
          onCompany={setShowCompany}
          onModel={setShowModel}
        />
      </div>
      <PrintPortal>
        <LabelSheets {...sheets} />
      </PrintPortal>
    </>
  );
}
