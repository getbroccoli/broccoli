import type { ReactNode } from "react";

import { t } from "../i18n";

type Props = {
  title: string;
  subtitle?: ReactNode;
  /** The buttons at the header's right, such as Delete and Claim. */
  actions?: ReactNode;
  attachments: ReactNode;
  children: ReactNode;
};

/** An expense's page: its title and actions, its receipts at the left and its fields at the right. */
export function ExpenseLayout({ title, subtitle, actions, attachments, children }: Props) {
  return (
    <>
      <ExpenseLayoutHeader title={title} subtitle={subtitle} actions={actions} />
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        <div className="min-w-0">{attachments}</div>
        <div className="min-w-0">{children}</div>
      </div>
    </>
  );
}

/** An expense page's title, subtitle and actions. */
export function ExpenseLayoutHeader({
  title,
  subtitle,
  actions,
}: Pick<Props, "title" | "subtitle" | "actions">) {
  return (
    <header className="flex flex-wrap items-start justify-between gap-3 pb-6">
      <title>{`${title} · ${t("app.name")}`}</title>
      <div className="flex min-w-0 flex-col gap-1">
        <h1
          tabIndex={-1}
          className="text-[26px] leading-tight font-semibold tracking-tight [overflow-wrap:anywhere] outline-none"
        >
          {title}
        </h1>
        {subtitle && <p className="text-sm text-muted-foreground">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </header>
  );
}
