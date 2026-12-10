import type { ReactNode } from "react";

import { t } from "@/i18n";

interface PageHeaderProps {
  title: string;
  description?: ReactNode;
  /** Controls right of the title, wrapping below it on a narrow screen. */
  actions?: ReactNode;
  /**
   * Receives the node the heading holds for an editable title; the plain title shows while that node
   * stays empty, so a page that draws nothing there keeps its own title.
   */
  titleHost?: (node: HTMLElement | null) => void;
}

/**
 * The title block at the top of every page. It also sets the document title, and its
 * heading receives focus after client-side navigation (see `useFocusHeadingOnNavigation`).
 */
export function PageHeader({ title, description, actions, titleHost }: PageHeaderProps) {
  return (
    <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3 pb-6">
      <div className="flex min-w-0 flex-col gap-1">
        <title>{`${title} · ${t("app.name")}`}</title>
        <h1
          tabIndex={-1}
          className="text-[26px] leading-tight font-semibold tracking-tight break-words outline-none"
        >
          {titleHost && <span ref={titleHost} className="peer block" />}
          <span className="peer-not-empty:hidden">{title}</span>
        </h1>
        {description && <p className="text-sm text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </header>
  );
}
