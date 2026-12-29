import { CaretLeft, CaretRight } from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import { cn } from "@getbroccoli/web-sdk/ui";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";

import { t } from "@/i18n";

export type Crumb = { label: string; to: string };

interface PageHeaderProps {
  title: string;
  description?: ReactNode;
  /** Controls right of the title, wrapping below it on a narrow screen. */
  actions?: ReactNode;
  /** The pages above this one, outermost first; this page's own title is not repeated. */
  trail?: Crumb[];
  /** A tab list, under the title; it scrolls sideways when it does not fit. */
  tabs?: ReactNode;
  /** The open tab, when it is a page of its own, so the browser's title names it before the heading. */
  openTab?: string;
  /**
   * Receives the node the heading holds for an editable title; the plain title shows while that node
   * stays empty, so a page that draws nothing there keeps its own title.
   */
  titleHost?: (node: HTMLElement | null) => void;
}

/** The page card's scroll offset, so a link to an anchor lands below the sticky bar. */
const BAR_HEIGHT = "--page-header-height";

/**
 * The title block at the top of every page. It also sets the document title, and its
 * heading receives focus after client-side navigation (see `useFocusHeadingOnNavigation`).
 * The breadcrumbs, title and tabs stay at the top of the scrolling card; the description scrolls away.
 */
export function PageHeader({
  title,
  description,
  actions,
  trail = [],
  tabs,
  openTab,
  titleHost,
}: PageHeaderProps) {
  const sentinel = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLElement>(null);
  const [stuck, setStuck] = useState(false);
  const parent = trail.at(-1);

  useEffect(() => {
    const observer = new IntersectionObserver((entries) =>
      // A busy page delivers several at once, oldest first.
      setStuck(!entries.at(-1)!.isIntersecting),
    );
    observer.observe(sentinel.current!);
    return () => observer.disconnect();
  }, []);

  // Measured before paint: the router scrolls to a link's anchor as soon as the page is in place.
  useLayoutEffect(() => {
    const root = document.documentElement;
    const setBarHeight = () => root.style.setProperty(BAR_HEIGHT, `${bar.current!.offsetHeight}px`);
    setBarHeight();
    const measure = new ResizeObserver(setBarHeight);
    measure.observe(bar.current!);
    return () => {
      measure.disconnect();
      root.style.removeProperty(BAR_HEIGHT);
    };
  }, []);

  return (
    <>
      {/* Leaves the view once the bar sticks. */}
      <div ref={sentinel} aria-hidden className="-mb-px h-px" />
      <header
        ref={bar}
        // On a short screen the bar scrolls away, as a long title would leave no room for the page.
        // The negative margins let the bar span the card, and keep the page where it was before it sticks.
        className={cn(
          "sticky top-0 z-30 [@media(max-height:500px)]:static -mx-4 -mt-3 flex flex-col gap-2 border-b border-transparent px-4 pt-3 md:-mx-8 md:px-8",
          tabs || description ? "pb-0" : "pb-3",
          stuck && "bg-card",
          stuck && !tabs && "border-border",
        )}
      >
        <title>{[openTab, title, t("app.name")].filter(Boolean).join(" · ")}</title>
        {parent && (
          <nav
            aria-label={t("shell.breadcrumb")}
            className={cn("text-[13px] text-muted-foreground", trail.length === 1 && "md:hidden")}
          >
            <Link
              to={parent.to}
              activeOptions={{ exact: true }}
              className="inline-flex items-center gap-1 hover:text-foreground md:hidden"
            >
              <CaretLeft aria-hidden size={12} weight="bold" />
              {parent.label}
            </Link>
            {trail.length > 1 && (
              <ol className="hidden flex-wrap items-center gap-1.5 md:flex">
                {trail.map((crumb, index) => (
                  <li key={crumb.to} className="flex items-center gap-1.5">
                    {index > 0 && (
                      <CaretRight aria-hidden size={12} weight="bold" className="opacity-60" />
                    )}
                    <Link
                      to={crumb.to}
                      activeOptions={{ exact: true }}
                      className="hover:text-foreground"
                    >
                      {crumb.label}
                    </Link>
                  </li>
                ))}
              </ol>
            )}
          </nav>
        )}
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
          <h1
            tabIndex={-1}
            className={cn(
              "min-w-0 text-[26px] leading-tight font-semibold tracking-tight break-words outline-none",
              // An editable title takes the row's free width; the actions stay beside it, however
              // long it is, until it would be too narrow to edit.
              titleHost !== undefined && "grow basis-60",
            )}
          >
            {titleHost && <span ref={titleHost} className="peer block" />}
            <span className="peer-not-empty:hidden">{title}</span>
          </h1>
          {actions && <div className="flex max-w-full shrink-0 items-center gap-2">{actions}</div>}
        </div>
        {tabs && <div className="overflow-x-auto [&_[data-slot=tabs-list]]:min-w-max">{tabs}</div>}
      </header>
      <div className={cn("pb-6", description && !tabs && "pt-1")}>
        {description && <p className="text-sm text-muted-foreground">{description}</p>}
      </div>
    </>
  );
}
