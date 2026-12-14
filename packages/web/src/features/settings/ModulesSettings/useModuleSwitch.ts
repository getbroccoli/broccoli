import { toast } from "sonner";
import { useCache, usePayloadMutation } from "@getbroccoli/web-sdk/data";

import { TurnModuleOffDocument, TurnModuleOnDocument } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { rememberSwitchedModule } from "./cache";

/**
 * Turns one module off or on: puts the answer in the cached list and says Broccoli restarts, since
 * a switch restarts it about a minute later.
 */
export function useModuleSwitch(turn: "on" | "off") {
  const cache = useCache();
  const [turnOff, turningOff] = usePayloadMutation(TurnModuleOffDocument);
  const [turnOn, turningOn] = usePayloadMutation(TurnModuleOnDocument);
  const state = turn === "off" ? turningOff : turningOn;
  const run = async (moduleId: string): Promise<boolean> => {
    try {
      const switched = await (turn === "off" ? turnOff : turnOn)({ variables: { moduleId } });
      if (!switched.optionalModule) return false;
      rememberSwitchedModule(cache, switched.optionalModule);
      toast(t("settings.modules.restarting"));
      return true;
    } catch {
      return false;
    }
  };
  return { run, pending: state.loading, refusal: state.payloadError, failed: !!state.error };
}
