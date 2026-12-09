import { ShieldCheck, X } from "@phosphor-icons/react";
import { Button, SheetTitle } from "@broccoli/web-sdk/ui";

import { t } from "@/i18n";

type Props = {
  /** The profile's name: its stored one, or the words for a new profile. */
  label: string;
  /** Whether the profile is built in, which the header marks. */
  builtIn: boolean;
  onClose: () => void;
};

/** The editor's sheet header: the profile's name and kind, and the close button. */
export function ProfileHeader({ label, builtIn, onClose }: Props) {
  return (
    <header className="flex items-center gap-4 border-b border-border px-6 py-5">
      <span
        aria-hidden
        className="grid size-10 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground"
      >
        <ShieldCheck size={20} />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <SheetTitle className="truncate">{label}</SheetTitle>
          {builtIn && (
            <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
              {t("settings.permissions.status.builtIn")}
            </span>
          )}
        </div>
        <p className="truncate text-[13px] text-muted-foreground">
          {t("settings.permissions.title")}
        </p>
      </div>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label={t("settings.permissions.close")}
        onClick={onClose}
      >
        <X />
      </Button>
    </header>
  );
}
