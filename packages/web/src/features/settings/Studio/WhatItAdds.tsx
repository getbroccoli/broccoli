import { Check } from "@phosphor-icons/react";

import { t } from "@/i18n";

import { GroupLabel } from "./GroupLabel";
import { noteSections } from "./noteSections";

type Props = {
  /** The agent's release note: a summary, then labelled lists. */
  note: string;
  noteSince?: string | null;
};

/** The agent's release note on the version: a summary, then its key pages and tables. */
export function WhatItAdds({ note, noteSince }: Props) {
  return (
    <div className="mt-2 border-t pt-4">
      <GroupLabel>
        {noteSince ? t("studio.card.newSince", { version: noteSince }) : t("studio.card.adds")}
      </GroupLabel>
      <div className="flex flex-col gap-4">
        {noteSections(note).map((section, index) =>
          section.kind === "text" ? (
            <p key={index} className="text-sm wrap-anywhere">
              {section.text}
            </p>
          ) : (
            <div key={index}>
              {section.label && <GroupLabel>{section.label}</GroupLabel>}
              <ul className="flex flex-col gap-2 text-sm">
                {section.items.map((item, itemIndex) => (
                  <li key={itemIndex} className="flex items-start gap-2.5 wrap-anywhere">
                    <Check
                      size={16}
                      weight="bold"
                      aria-hidden
                      className="mt-0.5 shrink-0 text-brand"
                    />
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          ),
        )}
      </div>
    </div>
  );
}
