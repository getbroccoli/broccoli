import { mkdtempDisposableSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { onTestFinished } from "vitest";

import {
  createJobRunner,
  createLogger,
  expect,
  startFakeHttpServer,
  startSimpleHttpServer,
  test,
  TEST_SECRET_BOX,
} from "#test/support";

import { createModules } from "./index";

test("the exchange rate fetch refuses a redirect to another server", async ({
  databaseUrl,
  orm,
  transact,
}) => {
  const other = await startFakeHttpServer(() => ({ status: 200, body: HISTORY_XML }));
  onTestFinished(() => other.stop());
  const ecb = await startSimpleHttpServer((_request, response) => {
    response.writeHead(302, { location: other.url }).end();
  });
  onTestFinished(() => ecb.stop());
  using dataDir = mkdtempDisposableSync(join(tmpdir(), "broccoli-exchange-rates-"));
  const logger = createLogger("silent");
  const { manifests } = createModules(
    {
      dataDir: dataDir.path,
      orm,
      transact,
      logger,
      secretBox: TEST_SECRET_BOX,
      jobs: createJobRunner(databaseUrl, logger).queue,
    },
    {
      deployment: { mode: "self_hosted" },
      release: "1.0",
      modules: [],
      brandLookupUrl: null,
      slack: null,
      broccoliAiUrl: null,
      openRouter: { url: "https://example.com", key: null },
      resendApiUrl: "https://example.com",
      googleRoutesUrl: "https://example.com",
      ecbHistoryUrl: ecb.url,
    },
  );
  const [fillEmpty] = manifests.flatMap(({ jobs }) => jobs?.["exchangeRates.fillEmpty"] ?? []);

  await expect.soft(fillEmpty!.run({})).rejects.toThrow();

  expect(other.paths).toEqual([]);
});

const HISTORY_XML = `<Envelope><Cube>
  <Cube time="2026-12-09"><Cube currency="USD" rate="1.08"/></Cube>
</Cube></Envelope>`;
