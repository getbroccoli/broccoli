import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { useCache, usePayloadMutation } from "@getbroccoli/web-sdk/data";

import { TurnModuleOffDocument, TurnModuleOnDocument } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { rememberSwitchedModule } from "./cache";
import { reloadAfterRestart } from "./reloadAfterRestart";

/**
 * Turns one module off or on: puts the answer in the cached list and says Broccoli restarts, since
 * a switch restarts it about a minute later. The tab reloads once Broccoli answers again.
 */
export function useModuleSwitch(turn: "on" | "off") {
  const cache = useCache();
  const [turnOff, turningOff] = usePayloadMutation(TurnModuleOffDocument);
  const [turnOn, turningOn] = usePayloadMutation(TurnModuleOnDocument);
  const state = turn === "off" ? turningOff : turningOn;
  const [restarting, setRestarting] = useState(false);
  const waiting = useRef<AbortController | null>(null);
  useEffect(() => () => waiting.current?.abort(), []);

  const run = async (moduleId: string): Promise<boolean> => {
    try {
      const switched = await (turn === "off" ? turnOff : turnOn)({ variables: { moduleId } });
      if (!switched.optionalModule) return false;
      rememberSwitchedModule(cache, switched.optionalModule);
      toast(t("settings.modules.restarting"));
      return await waitForRestart();
    } catch {
      return false;
    }
  };

  const waitForRestart = async (): Promise<boolean> => {
    const controller = new AbortController();
    waiting.current = controller;
    setRestarting(true);
    try {
      await reloadAfterRestart(controller.signal);
      return true;
    } finally {
      if (waiting.current === controller) waiting.current = null;
      if (!controller.signal.aborted) setRestarting(false);
    }
  };

  return {
    run,
    pending: state.loading || restarting,
    refusal: state.payloadError,
    failed: !!state.error,
  };
}
