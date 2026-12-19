import type { AssetLabel } from "../labels";

import { QrMark } from "./QrMark";

type Props = {
  label: AssetLabel;
  company: string;
  showCompany: boolean;
  showModel: boolean;
};

/** One label: its QR code, and the lines the sheet still shows. */
export function LabelMark({ label, company, showCompany, showModel }: Props) {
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
