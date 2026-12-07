import { createContext, use, type ComponentType, type ReactNode } from "react";

import type { SetupInviteSearch } from "./setupInviteSearch";
import type { SetupWidth } from "./SetupStepForm";

/** What setup's frame gives a module's setup page; setup's flow stays the app's. */
export interface SetupFrame {
  /** Setup's steps beside the page's card, with the module's step as the current one. */
  Layout: ComponentType<SetupFrameLayoutProps>;
  /** Opens the page after the module's step in this instance's setup flow, keeping `search`. */
  goNext: (search: SetupInviteSearch) => void;
  /** The setup page before the module's page, where Back lands after reopening the review. */
  previous: string | undefined;
}

export interface SetupFrameLayoutProps {
  title: string;
  description?: string;
  width?: SetupWidth;
  children?: ReactNode;
}

/** Provides setup's frame to the module setup page inside it. */
export const SetupFrameProvider = createContext<SetupFrame | null>(null);

/** Setup's frame around a module's setup page. */
export function useSetupFrame(): SetupFrame {
  const frame = use(SetupFrameProvider);
  if (!frame) throw new Error("A module setup page renders inside setup's frame");
  return frame;
}
