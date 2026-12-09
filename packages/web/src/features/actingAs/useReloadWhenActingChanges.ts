import { useReloadOnIdentityChange } from "@/lib/useIdentityChange";

export const ACTING_AS_CHANNEL = "broccoli-acting-as";

export function useReloadWhenActingChanges() {
  useReloadOnIdentityChange(ACTING_AS_CHANNEL);
}
