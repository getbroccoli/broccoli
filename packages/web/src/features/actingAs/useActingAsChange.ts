import { useIdentityChange } from "@/lib/useIdentityChange";

import { ACTING_AS_CHANNEL } from "./useReloadWhenActingChanges";

export function useActingAsChange<Args extends unknown[]>(
  action: (...args: Args) => Promise<boolean>,
) {
  return useIdentityChange(action, ACTING_AS_CHANNEL);
}
