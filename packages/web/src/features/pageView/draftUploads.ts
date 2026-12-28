import type { PageActionBinding } from "@getbroccoli/web-sdk/pages";
import { createContext } from "react";

/** Whether an action could submit a draft before its image links have been written. */
export function draftActionBlocked(
  action: PageActionBinding | undefined,
  pendingPaths: Iterable<string>,
): boolean {
  const paths = [...pendingPaths];
  if (!paths.length) return false;
  if (action?.action === "result") {
    // Process results send the whole draft; Back and Cancel conventionally leave the edit.
    return action.params.code !== "back" && action.params.code !== "cancel";
  }
  const saves = action?.action === "call" || action?.action === "createRecord";
  return saves && readsPendingDraft(action.params, paths);
}

/** A page's pending fields, with a live snapshot for events and a subscription for Save controls. */
export function createDraftUploads() {
  let pending = new Map<string, string>();
  const listeners = new Set<() => void>();
  return {
    getSnapshot: () => pending,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    setPending: (id: string, path: string | undefined) => {
      if (pending.get(id) === path) return;
      pending = new Map(pending);
      if (path === undefined) pending.delete(id);
      else pending.set(id, absolutePath(path));
      for (const listener of listeners) listener();
    },
  };
}

export const DraftUploads = createContext(createDraftUploads());

function readsPendingDraft(value: unknown, paths: readonly string[]): boolean {
  if (typeof value !== "object" || value === null) return false;
  for (const key of ["$state", "$bindState"] as const) {
    const read = (value as Record<string, unknown>)[key];
    if (typeof read !== "string") continue;
    const path = absolutePath(read);
    return (
      path === "/" || paths.some((pending) => pending === path || pending.startsWith(`${path}/`))
    );
  }
  // shortcut: dynamic reads may include the draft, resolve their paths if a caller needs them during uploads.
  if ("$template" in value || "$item" in value || "$bindItem" in value) return true;
  return Object.values(value).some((part) => readsPendingDraft(part, paths));
}

function absolutePath(path: string): string {
  return path.startsWith("/") ? path : `/${path}`;
}
