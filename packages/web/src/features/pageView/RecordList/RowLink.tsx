import type { MouseEvent, ReactNode } from "react";

type Props = {
  href: string;
  /** Opens the row in this tab. */
  onPick: () => void;
  /** Out of the Tab order, for a row's second link to the same page. */
  skipsTab?: boolean;
  className?: string;
  children: ReactNode;
};

/** A row's link to its page: a plain click picks the row, any other is the browser's, such as a new tab. */
export function RowLink({ href, onPick, skipsTab, className, children }: Props) {
  const pickOnPlainClick = (event: MouseEvent) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    onPick();
  };
  return (
    <a
      href={href}
      onClick={pickOnPlainClick}
      tabIndex={skipsTab ? -1 : undefined}
      className={className}
    >
      {children}
    </a>
  );
}
