import { t } from "@/i18n";

/** The line in place of a part that broke: the browser keeps a file that did not arrive until a reload. */
export function ModulePartFailed() {
  return (
    <p role="alert" className="text-sm text-muted-foreground">
      {t("app.modulePart.failed")}
    </p>
  );
}
