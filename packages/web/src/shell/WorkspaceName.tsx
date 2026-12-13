import { cn, Skeleton } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

type Props = {
  /** The company the shell read, or nothing while it is still reading it. */
  company: { name: string | null } | undefined;
  /** The look of the name, which the menu and the frame set differently. */
  className?: string;
};

/**
 * The company's name: a placeholder until the company is read, so the shell never shows Broccoli's
 * own name, or another made-up value, in its place. A page with no company reads `name: null`, and
 * then shows Broccoli's name as the page's own.
 */
export function WorkspaceName({ company, className }: Props) {
  if (!company) return <Skeleton className={cn("h-4 w-24", className)} />;
  const name = company.name ?? t("workspace.name");
  return (
    <span title={name} className={className}>
      {name}
    </span>
  );
}
