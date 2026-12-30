import type { Deployment, Mode } from "../../src/core/env";

/** A deployment in this mode; a managed one's relays answer nothing. */
export function testDeployment(mode: Mode): Deployment {
  switch (mode) {
    case "managed":
      return {
        mode,
        instanceId: "test-instance",
        accountsOrigin: "https://accounts.example.com",
        mailRelayUrl: "http://127.0.0.1:9",
      };
    case "sandbox":
      return {
        mode,
        sandboxId: "test-sandbox",
        runId: "test-run",
        readoutToken: "test-readout",
        name: "Test sandbox",
        release: "1.0",
        slot: "AGENT",
      };
    case "self_hosted":
      return { mode };
  }
}
