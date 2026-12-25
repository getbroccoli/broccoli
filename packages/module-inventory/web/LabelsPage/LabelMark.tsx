import type { AssetLabel } from "../labels";

import { QrMark } from "./QrMark";

type Props = {
  label: AssetLabel;
  company: string;
  showCompany: boolean;
  showModel: boolean;
};

/** A tag longer than this is set small, or it would push the other lines off the label. */
const LARGE_TAG_LENGTH = 10;

/** One label: its QR code, and the lines the sheet still shows. */
export function LabelMark({ label, company, showCompany, showModel }: Props) {
  return (
    <div className="labels-mark">
      <QrMark value={label.address} />
      <div className="labels-copy">
        {showCompany && company !== "" && <p className="labels-company">{company}</p>}
        {showModel && <p className="labels-model">{label.model}</p>}
        <p
          className={
            label.tag.length > LARGE_TAG_LENGTH ? "labels-tag labels-tag-long" : "labels-tag"
          }
        >
          {label.tag}
        </p>
      </div>
    </div>
  );
}
