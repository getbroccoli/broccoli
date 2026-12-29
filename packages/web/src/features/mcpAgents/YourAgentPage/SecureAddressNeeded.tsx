import { ArrowSquareOut } from "@phosphor-icons/react";
import { buttonVariants, cn } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";
import { SETUP_GUIDE_URL } from "@/lib/selfHosting";

type Props = { client: string };

/** Claude and ChatGPT reach Broccoli only over HTTPS, so there is nothing to connect here yet. */
export function SecureAddressNeeded({ client }: Props) {
  return (
    <div className="flex flex-col items-start gap-3 p-6 text-sm max-sm:px-4 max-sm:py-5">
      <div>
        <p className="font-semibold">{t("mcpAgents.secure.title", { client })}</p>
        <p className="text-muted-foreground">{t("mcpAgents.secure.detail")}</p>
      </div>
      <a
        href={SETUP_GUIDE_URL}
        target="_blank"
        rel="noreferrer"
        className={cn(buttonVariants({ variant: "outline" }), "h-9 max-sm:h-11 max-sm:w-full")}
      >
        {t("mcpAgents.secure.guide")}
        <ArrowSquareOut aria-hidden />
      </a>
    </div>
  );
}
