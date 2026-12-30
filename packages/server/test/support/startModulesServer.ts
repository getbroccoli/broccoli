import { createModules, loadLiveBuildPackages } from "@getbroccoli/api";
import { createLogger, startServer, testLiveImage, waitForStartup } from "@getbroccoli/api/testing";
import { expect, onTestFinished } from "vitest";

import { optionalModules } from "../../src/modules";

/** A server whose optional modules follow their switches, as an installed Broccoli's do; a switch stops it. */
export async function startModulesServer(databaseUrl: string, dataDir: string) {
  const stopped = Promise.withResolvers<void>();
  const deployment = { mode: "self_hosted" } as const;
  const logger = createLogger("silent");
  const running = await startServer(
    { deployment, databaseUrl, dataDir, port: 0 },
    logger,
    async (core) => {
      const { modules, catalogue, removeStaging } = await loadLiveBuildPackages({
        ...core,
        ...testLiveImage,
        builtIn: optionalModules({ timeOff: true, expenses: false, inventory: false }),
      });
      onTestFinished(removeStaging);
      return createModules(core, {
        ...testLiveImage,
        deployment,
        modules,
        catalogue,
        brandLookupUrl: null,
        slack: null,
        broccoliAiUrl: null,
        resendApiUrl: "https://example.com",
        googleRoutesUrl: "https://example.com",
        ecbHistoryUrl: null,
        openRouter: { url: "https://example.com", key: null },
      });
    },
    { afterStop: () => Promise.resolve(stopped.resolve()) },
  );
  onTestFinished(() => running.stop());
  expect(await waitForStartup(running)).toMatchObject({ status: "ready" });
  return { url: running.url, stopped: stopped.promise };
}
