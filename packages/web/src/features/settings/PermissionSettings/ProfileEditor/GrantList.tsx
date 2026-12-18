import { Button } from "@getbroccoli/web-sdk/ui";

import { type MessageKey, t } from "@/i18n";

import type { ProfileGrant } from "../profileGrid";

type Props = {
  titleKey: MessageKey;
  noteKey: MessageKey;
  rows: readonly { label: string; grant: ProfileGrant }[];
  disabled: boolean;
  onRemove: (grant: ProfileGrant) => void;
};

/** A read-only list of a profile's grants the grid cannot show, each with Remove. */
export function GrantList({ titleKey, noteKey, rows, disabled, onRemove }: Props) {
  if (rows.length === 0) return null;
  return (
    <section className="flex min-w-0 flex-col gap-2">
      <h4 className="text-sm font-semibold">{t(titleKey)}</h4>
      <p className="text-xs text-muted-foreground">{t(noteKey)}</p>
      <ul className="flex flex-col gap-1.5">
        {rows.map(({ label, grant }, index) => (
          <li
            key={`${grant.object}-${grant.scope}-${index}`}
            className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-lg border border-border px-3 py-2"
          >
            <span className="min-w-0 text-sm [overflow-wrap:anywhere]">{label}</span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={disabled}
              aria-label={t("settings.permissions.grant.removeLabel", { grant: label })}
              onClick={() => onRemove(grant)}
            >
              {t("settings.permissions.grant.remove")}
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}
