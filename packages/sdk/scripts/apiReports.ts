// Checks each entry point's API report against the built types, or with `--local` rewrites the
// reports. Run after `pnpm build`.
import { join } from "node:path";

import { Extractor, ExtractorConfig } from "@microsoft/api-extractor";

const packageJsonPath = join(import.meta.dirname, "../package.json");
const configPath = join(import.meta.dirname, "../api-extractor.json");
const localBuild = process.argv.includes("--local");
const ENTRIES = ["", "dates", "db", "module", "events", "jobs", "graphql", "security"];

let failed = false;
for (const entry of ENTRIES) {
  const configObject = ExtractorConfig.loadFile(configPath);
  configObject.mainEntryPointFilePath = `<projectFolder>/dist/${entry ? `${entry}/` : ""}index.d.ts`;
  configObject.apiReport = {
    enabled: true,
    ...configObject.apiReport,
    reportFileName: entry ? `sdk.${entry}` : "sdk",
  };
  const config = ExtractorConfig.prepare({
    configObject,
    configObjectFullPath: configPath,
    packageJsonFullPath: packageJsonPath,
  });
  const result = Extractor.invoke(config, { localBuild });
  failed ||= !result.succeeded;
}
process.exitCode = failed ? 1 : 0;
