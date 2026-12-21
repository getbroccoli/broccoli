import { t } from "../i18n";

/** The per diem settings forms' errors: an amount that can't be saved, then the save's failure. */
export function PerDiemFormErrors({
  invalidText,
  failure,
}: {
  invalidText: string | null;
  failure: string | undefined;
}) {
  return (
    <>
      {invalidText && (
        <p role="alert" className="text-sm text-destructive">
          {invalidText}
        </p>
      )}
      {failure && (
        <p role="alert" className="text-sm text-destructive">
          {t("settings.perDiem.saveFailed", { message: failure })}
        </p>
      )}
    </>
  );
}
