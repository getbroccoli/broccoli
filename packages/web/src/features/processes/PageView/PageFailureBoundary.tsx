import { WarningCircle } from "@phosphor-icons/react";
import { Component, type ReactNode } from "react";

import { t } from "@/i18n";

/** Which page this is, for the log when it fails. */
export interface PageIds {
  moduleId: string;
  processKey: string;
  stepKey: string;
}

type Props = { ids: PageIds; children: ReactNode };

/** Shows "This page needs fixing" in place of a page that fails to read or render, and logs which page it is. */
export class PageFailureBoundary extends Component<Props, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error) {
    // Identifiers and the problem only; a page's spec holds no record values.
    console.error("Page failed to render", this.props.ids, error.message);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div
        role="alert"
        className="flex flex-col items-center gap-3 rounded-xl border bg-card px-6 py-14 text-center"
      >
        <span className="flex size-9 items-center justify-center rounded-[10px] bg-muted text-destructive">
          <WarningCircle size={18} aria-hidden />
        </span>
        <p className="text-sm font-medium">{t("processes.page.needsFixing")}</p>
        <p className="text-[12.5px] text-muted-foreground">
          {t("processes.page.needsFixingDetail")}
        </p>
      </div>
    );
  }
}
