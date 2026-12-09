import {
  SetupFrameProvider,
  type SetupFrameLayoutProps,
  type SetupInviteSearch,
} from "@getbroccoli/web-sdk/setup";
import { type RouteComponent, useNavigate } from "@tanstack/react-router";

import { SetupLayout } from "./SetupLayout";
import { useSetupPages } from "./useSetupPages";

/** A module's setup page in setup's frame: the layout with the module's step, and the way on. */
export function moduleSetupPage(moduleId: string, Page: RouteComponent): RouteComponent {
  // Made once per page, so the layout keeps its identity and the page never remounts.
  const Layout = (props: SetupFrameLayoutProps) => <SetupLayout {...props} step={moduleId} />;
  const FramedPage = () => {
    const { next, previous } = useSetupPages(moduleId);
    const navigate = useNavigate();
    const goNext = (search: SetupInviteSearch) => void navigate({ to: next, search });
    return (
      <SetupFrameProvider value={{ Layout, goNext, previous }}>
        <Page />
      </SetupFrameProvider>
    );
  };
  // The router loads a lazy page's code before it renders, as without the frame.
  return Object.assign(FramedPage, { preload: Page.preload });
}
