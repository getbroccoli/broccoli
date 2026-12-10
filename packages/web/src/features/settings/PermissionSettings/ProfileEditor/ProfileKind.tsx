import { t } from "@/i18n";

/** The pill beside a profile's description: built in, or custom. */
export function ProfileKind({ builtIn }: { builtIn: boolean }) {
  return (
    <span className="mr-2 rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium">
      {t(builtIn ? "settings.permissions.status.builtIn" : "settings.permissions.status.custom")}
    </span>
  );
}
