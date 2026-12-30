import { t } from "@/i18n";

type Props = {
  /** What did not load, as the person knows it: the tab's label or the module's name. */
  title: string;
};

/** The line in place of a part that broke: the browser keeps a file that did not arrive until a reload. */
export function ModulePartFailed({ title }: Props) {
  return (
    <p role="alert" className="text-sm text-muted-foreground">
      {t("app.modulePart.failed", { title })}
    </p>
  );
}
