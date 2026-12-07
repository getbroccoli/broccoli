import type { LinkProps } from "@tanstack/react-router";

/** A module's part of setup, whose own pages the owner fills before finishing. */
export interface SetupPart {
  /** Its own page, after Approve and before Who. */
  page: ModuleSetupPage;
  /** What its pages chose, added to what finishing setup sends. */
  finishInput: () => Record<string, unknown>;
  /** What a fresh company sends instead, whose own pages never come up: its defaults. */
  freshFinishInput?: () => Record<string, unknown>;
  /** Forgets what its pages chose, once setup finishes. */
  forget: () => void;
}

/** A module's own setup page. */
export interface ModuleSetupPage {
  id: string;
  title: string;
  /** A page under /setup, so finishing it moves setup on. */
  path: Extract<LinkProps["to"], `/setup/${string}`>;
}
