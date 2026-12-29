import { ArrowSquareOut } from "@phosphor-icons/react";
import { buttonVariants, cn } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

type Props = {
  /** The app's name, such as "ChatGPT". */
  client: string;
  /** The company's name; null before the owner saves it. */
  company: string | null;
  url: string;
};

/** The plugin the company shared, where a person only signs in. */
export function SharedPlugin({ client, company, url }: Props) {
  return (
    <div className="flex flex-col items-start gap-4">
      <div className="flex flex-col gap-1">
        <h3 className="text-lg leading-6 font-semibold wrap-anywhere">
          {t("mcpAgents.shared.title", {
            company: company ?? t("mcpAgents.shared.unnamedCompany"),
            client,
          })}
        </h3>
        <p className="text-sm text-muted-foreground">{t("mcpAgents.shared.detail")}</p>
      </div>
      <a
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        className={cn(buttonVariants(), "h-9 max-sm:h-11 max-sm:w-full")}
      >
        {t("mcpAgents.shared.open", { client })}
        <ArrowSquareOut aria-hidden />
      </a>
    </div>
  );
}
