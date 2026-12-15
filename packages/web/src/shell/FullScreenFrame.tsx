import { useRef, type ReactNode } from "react";
import { Toaster } from "@getbroccoli/web-sdk/ui";

import { useFavicon } from "@/lib/useFavicon";

import { CompanyLogo } from "./CompanyLogo";
import { useFocusHeadingOnNavigation } from "./useFocusHeadingOnNavigation";
import { WorkspaceName } from "./WorkspaceName";

type Props = {
  /** Who the page belongs to: a placeholder for the name until it reads, or null for no company. */
  company: { name: string | null; logoUrl: string | null } | undefined;
  /** Across the top, such as the acting-as banner. */
  banner?: ReactNode;
  /** The way back to the app, for a signed-in person. */
  backLink?: ReactNode;
  children: ReactNode;
};

/**
 * The full-height frame of a page shown without the app's menu: the company's logo and name, a
 * way back, and the page on a card that owns its own scroll. Phone first, and reads no session.
 */
export function FullScreenFrame({ company, banner, backLink, children }: Props) {
  const main = useRef<HTMLElement>(null);
  useFocusHeadingOnNavigation(main);
  useFavicon(company?.logoUrl);

  return (
    <div className="flex h-full flex-col">
      {banner}
      <div className="surface-grain flex min-h-0 w-full flex-1 flex-col bg-app-backdrop">
        <header className="flex shrink-0 items-center gap-3 px-3 py-2 md:px-4 md:py-3">
          <CompanyLogo url={company?.logoUrl} />
          <WorkspaceName
            company={company}
            className="min-w-0 flex-1 truncate text-sm font-semibold tracking-tight"
          />
          {backLink}
        </header>
        <main ref={main} className="flex min-h-0 min-w-0 flex-1 p-2 pt-0 md:p-3 md:pt-0">
          <div className="w-full overflow-y-auto rounded-2xl border border-border bg-card shadow-[0_1px_2px_rgba(0,0,0,0.04),0_8px_30px_rgba(0,0,0,0.04)]">
            <div className="mx-auto max-w-6xl px-4 py-6 md:px-8 md:py-8">{children}</div>
          </div>
        </main>
      </div>
      <Toaster />
    </div>
  );
}
