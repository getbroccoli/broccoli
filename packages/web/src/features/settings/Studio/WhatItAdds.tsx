import { Check } from "@phosphor-icons/react";

import { t } from "@/i18n";

import { GroupLabel } from "./GroupLabel";
import { noteBlocks } from "./noteBlocks";

type Props = {
  /** The agent's note, a line per thing it adds. */
  note: string;
};

/** The agent's note on the version, a line per thing it adds. */
export function WhatItAdds({ note }: Props) {
  const lines = noteBlocks(note);
  return (
    <div className="mt-2 border-t pt-4">
      <GroupLabel>{t("studio.card.adds")}</GroupLabel>
      <ul className="flex flex-col gap-2 text-sm">
        {lines.map((line, index) => (
          <li key={index} className="flex items-start gap-2.5 wrap-anywhere">
            <Check size={16} weight="bold" aria-hidden className="mt-0.5 shrink-0 text-brand" />
            {line}
          </li>
        ))}
      </ul>
    </div>
  );
}
