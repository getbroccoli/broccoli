import { useQuery } from "@apollo/client/react";
import { UsersThree } from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import { useViewer } from "@getbroccoli/web-sdk/people";
import { buttonVariants, cn } from "@getbroccoli/web-sdk/ui";

import { AgentPluginsDocument } from "@/__generated__/graphql";
import { t } from "@/i18n";

/** Asks an admin who just made a ChatGPT plugin to share it; stays away once the company has one. */
export function SharePluginCard() {
  const admin = useViewer().operations.includes("MANAGE_WORKSPACE");
  const { data } = useQuery(AgentPluginsDocument, { skip: !admin });
  if (!data || data.company.chatgptPluginUrl) return null;
  return (
    <section className="flex flex-wrap items-center gap-3 rounded-2xl border p-4">
      <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground">
        <UsersThree size={16} aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <h2 className="text-sm font-semibold">{t("mcpAgents.share.title")}</h2>
        <p className="text-[12.5px] text-muted-foreground">{t("mcpAgents.share.detail")}</p>
      </div>
      <Link
        to="/settings/workspace"
        hash="plugin-settings"
        className={cn(
          buttonVariants({ variant: "outline", size: "sm" }),
          "max-sm:h-11 max-sm:w-full",
        )}
      >
        {t("mcpAgents.share.open")}
      </Link>
    </section>
  );
}
