import { createStateStore } from "@json-render/react";
import type { PageActionBinding } from "@getbroccoli/web-sdk/pages";

import { addressOf } from "../addressOf";

/** A `navigate` action's params, as the page's parser lets them through. */
type Address = { page: string; params?: Record<string, string | number | { $state: string }> };

/**
 * The address of the page a row's pick opens: the list's `select` action, read from the page's
 * state as that pick leaves it; null when the pick opens no page.
 */
export function rowAddressOf(
  select: PageActionBinding | undefined,
  state: Record<string, unknown>,
  picked: { path: string | undefined; value: string },
): string | null {
  if (select?.action !== "navigate") return null;
  const { page, params = {} } = select.params as Address;
  const store = createStateStore(state);
  if (picked.path) store.set(picked.path, picked.value);
  const values = Object.entries(params).map(([name, value]): [string, unknown] => [
    name,
    typeof value === "object" ? store.get(value.$state) : value,
  ]);
  return addressOf(page, Object.fromEntries(values));
}
