import { SetupFrameProvider, type SetupFrameLayoutProps } from "@broccoli/web-sdk/setup";
import type { RouteComponent } from "@tanstack/react-router";

import { SetupLayout } from "./SetupLayout";
import { useSetupPages } from "./useSetupPages";

/** A module's setup page in setup's frame: the layout with the module's step, and the page after it. */
export function moduleSetupPage(moduleId: string, Page: RouteComponent): RouteComponent {
  // Made once per page, so the layout keeps its identity and the page never remounts.
  const Layout = (props: SetupFrameLayoutProps) => <SetupLayout step={moduleId} {...props} />;
  const FramedPage = () => {
    const { next } = useSetupPages(moduleId);
    return (
      <SetupFrameProvider value={{ Layout, next }}>
        <Page />
      </SetupFrameProvider>
    );
  };
  // The router loads a lazy page's code before it renders, as without the frame.
  return Object.assign(FramedPage, { preload: Page.preload });
}
