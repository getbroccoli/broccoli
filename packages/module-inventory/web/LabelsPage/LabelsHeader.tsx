import { useNavigate } from "@getbroccoli/web-sdk/router";
import { Button } from "@getbroccoli/web-sdk/ui";
import { Printer } from "@phosphor-icons/react";

import { t } from "../i18n";

type Props = { count: number };

/** The page title, and Back and Print. */
export function LabelsHeader({ count }: Props) {
  const title = count === 1 ? t("labels.title.one") : t("labels.title", { count: String(count) });
  const back = useBack();
  return (
    <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3 pb-6">
      <div>
        <title>{`${title} · ${t("app.name")}`}</title>
        <h1
          tabIndex={-1}
          className="text-[26px] leading-tight font-semibold tracking-tight outline-none"
        >
          {title}
        </h1>
        {count > 1 && <p className="pt-1 text-sm text-muted-foreground">{t("labels.subtitle")}</p>}
      </div>
      <div className="flex items-center gap-2">
        <Button type="button" variant="outline" onClick={back}>
          {t("labels.back")}
        </Button>
        <Button type="button" onClick={() => window.print()}>
          <Printer aria-hidden />
          {t("labels.print")}
        </Button>
      </div>
    </header>
  );
}

/** Back to the page that opened the labels, or to the catalogue when this address was opened alone. */
function useBack() {
  const navigate = useNavigate();
  return () => {
    if (window.history.length > 1) window.history.back();
    else void navigate({ href: "/inventory" });
  };
}
