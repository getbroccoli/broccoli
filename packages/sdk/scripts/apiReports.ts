// Checks each package export's API report against its built types, or with `--local` rewrites the
// reports. Run after `pnpm build`.
import { readdirSync } from "node:fs";
import { join } from "node:path";

import { Extractor, ExtractorConfig } from "@microsoft/api-extractor";

import packageJson from "../package.json" with { type: "json" };

const packageJsonPath = join(import.meta.dirname, "../package.json");
const configPath = join(import.meta.dirname, "../api-extractor.json");
const reportFolder = join(import.meta.dirname, "../reports");
const localBuild = process.argv.includes("--local");

const reportNames = Object.entries(packageJson.exports).map(([subpath, { types }]) => {
  const reportName = subpath === "." ? "sdk" : `sdk${subpath.slice(1).replaceAll("/", ".")}`;
  const configObject = ExtractorConfig.loadFile(configPath);
  configObject.mainEntryPointFilePath = `<projectFolder>/${types}`;
  configObject.apiReport = { enabled: true, ...configObject.apiReport, reportFileName: reportName };
  const config = ExtractorConfig.prepare({
    configObject,
    configObjectFullPath: configPath,
    packageJsonFullPath: packageJsonPath,
  });
  if (!Extractor.invoke(config, { localBuild }).succeeded) process.exitCode = 1;
  return `${reportName}.api.md`;
});

// A report left behind by a removed export would still look like part of the contract.
const strayReports = readdirSync(reportFolder).filter(
  (file) => file.endsWith(".api.md") && !reportNames.includes(file),
);
if (strayReports.length > 0) {
  console.error(`Reports without a package export: ${strayReports.join(", ")}`);
  process.exitCode = 1;
}
